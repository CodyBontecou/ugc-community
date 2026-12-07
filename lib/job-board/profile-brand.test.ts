import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile } from "./profiles";
import { ownBrand, publicBrand, publicBrands, removeProfileImage, saveProfileImage, serveProfileMedia, setAccent } from "./profile-brand";
import { ACCENTS } from "./profile-brand-shared";
import { actOnCommunityReport, communityQueue, reportCommunityContent } from "./community-reports";
import type { CollabMail } from "./collab-email";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const bucket = await mf.getR2Bucket("CREATOR_MEDIA") as unknown as R2Bucket;
const profile = { name: "Jamie Rivera", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
const GIF = new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x00\x00\x00;");
const mailbox: CollabMail[] = [];
const send = async (mail: CollabMail) => { mailbox.push(mail); };
const fileOf = (url: string | null) => url!.split("/").pop()!;

async function creator(id: string) {
  const now = Date.now();
  await db.prepare("INSERT OR IGNORE INTO users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)").bind(id, id, `${id}@example.com`, now, now).run();
  await saveCreatorProfile(db, id, { ...profile, searchable: true });
}

before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

test("accent presets stay readable on light and dark pages", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [id, accent] of Object.entries(ACCENTS)) {
    for (const page of ["#FFFFFF", "#FDF9F7"]) assert.ok(ratio(accent.light, page) >= 4.5, `${id} light on ${page}`);
    for (const page of ["#0A0A0A", "#1A1A1A"]) assert.ok(ratio(accent.dark, page) >= 4.5, `${id} dark on ${page}`);
  }
});

test("brand kit: needs a profile, takes PNG/JPEG/WebP only, replaces and removes images", async () => {
  const now = Date.now();
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ('no-profile', 'x', 'x@example.com', 1, ?, ?)").bind(now, now).run();
  await assert.rejects(saveProfileImage(db, bucket, "no-profile", "photo", PNG), /Save your creator profile first/);

  await creator("kit");
  assert.deepEqual(await publicBrand(db, "kit"), { photo: null, header: null, accent: null });
  await assert.rejects(saveProfileImage(db, bucket, "kit", "photo", GIF), /PNG, JPEG or WebP/);
  await assert.rejects(saveProfileImage(db, bucket, "kit", "photo", new Uint8Array(3 * 1024 * 1024)), /up to 2 MB/);

  const first = await saveProfileImage(db, bucket, "kit", "photo", PNG);
  assert.match(first.photo ?? "", /^\/profile-media\/[a-f0-9]{32}\.png$/);
  assert.equal((await serveProfileMedia(db, bucket, fileOf(first.photo))).status, 200);

  const second = await saveProfileImage(db, bucket, "kit", "photo", PNG);
  assert.notEqual(second.photo, first.photo);
  assert.equal(await bucket.get(`profile-media/${fileOf(first.photo)}`), null, "the replaced file is deleted");
  assert.equal((await serveProfileMedia(db, bucket, fileOf(first.photo))).status, 404);

  await saveProfileImage(db, bucket, "kit", "header", PNG);
  await setAccent(db, "kit", "teal");
  await assert.rejects(setAccent(db, "kit", "#ff0000"), /Pick one of the accent colors/);
  const shown = await publicBrand(db, "kit");
  assert.equal(shown.accent, "teal");
  assert.ok(shown.header);
  assert.equal((await publicBrands(db, ["kit", "nobody"])).get("kit")?.accent, "teal");

  const removed = await removeProfileImage(db, bucket, "kit", "header");
  assert.equal(removed.header, null);
  await setAccent(db, "kit", null);
  assert.equal((await publicBrand(db, "kit")).accent, null);
  // Saving the profile form again leaves the kit alone.
  await saveCreatorProfile(db, "kit", { ...profile, headline: "New headline" });
  assert.equal((await publicBrand(db, "kit")).photo, second.photo);
});

test("brand kit moderation: report by file name, hide, fall back, and a new upload clears the hide", async () => {
  await creator("reported");
  const brand = await saveProfileImage(db, bucket, "reported", "photo", PNG);
  await saveProfileImage(db, bucket, "reported", "header", PNG);
  const photo = fileOf(brand.photo);

  await assert.rejects(reportCommunityContent(db, { subjectType: "profile_images", subjectId: photo, reason: "unsafe" }, { key: "user:reported", userId: "reported" }), /your own images/);
  await assert.rejects(reportCommunityContent(db, { subjectType: "profile_images", subjectId: "0".repeat(32) + ".png", reason: "unsafe" }, { key: "anon:1", userId: null }), /isn’t shown any more/);
  const report = await reportCommunityContent(db, { subjectType: "profile_images", subjectId: photo, reason: "unsafe" }, { key: "anon:1", userId: null });
  assert.equal(report.firstReport, true);

  const entry = (await communityQueue(db)).find(item => item.subjectType === "profile_images");
  assert.equal(entry?.subjectId, "reported", "filed under the creator, not the file");
  assert.match(entry?.images?.photo ?? "", /^\/api\/admin\/profile-media\//);

  await actOnCommunityReport(db, { subjectType: "profile_images", subjectId: "reported", action: "hide_photo", note: "" }, "admin@example.com", { send });
  const after = await publicBrand(db, "reported");
  assert.equal(after.photo, null, "hidden photo falls back to initials");
  assert.ok(after.header, "the header stays");
  assert.equal((await ownBrand(db, "reported")).photoHidden, true);
  assert.equal((await serveProfileMedia(db, bucket, photo)).status, 404, "a hidden image's own URL stops working");
  assert.match(mailbox.at(-1)?.subject ?? "", /image on your profile was hidden/);
  assert.equal((await communityQueue(db)).some(item => item.subjectType === "profile_images"), false);

  const replaced = await saveProfileImage(db, bucket, "reported", "photo", PNG);
  assert.equal(replaced.photoHidden, false);
  assert.ok((await publicBrand(db, "reported")).photo);
});
