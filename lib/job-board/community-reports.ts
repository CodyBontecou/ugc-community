import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { moderationEmail, type CollabMailer } from "./collab-email";
import { collabForToken, collabOwner, removeTestimonial, revokeCollab } from "./collabs";
import { COMMUNITY_REPORT_REASONS, reasonLabel, type CommunitySubject } from "./community-reports-shared";
import { setItemHidden } from "./portfolio";
import { hideProfileImage, ownBrand } from "./profile-brand";

/**
 * Reports on portfolio videos, testimonials and confirmation requests, and the admin queue that resolves them
 * (designs: "Reports — report dialog and admin queue"). Reporting needs no account; one open report per reporter and
 * subject. Every admin action resolves the subject's open reports, is logged with the admin, and emails the creator.
 */

const SUBJECTS = Object.keys(COMMUNITY_REPORT_REASONS) as [CommunitySubject, ...CommunitySubject[]];
export const communityReportSchema = z.object({
  subjectType: z.enum(SUBJECTS),
  /** The item or collab id; for a confirmation request, the brand's link token instead. */
  subjectId: z.string().trim().min(1).max(100),
  reason: z.string().max(40),
  details: z.string().trim().max(500).default(""),
}).refine(input => input.reason in COMMUNITY_REPORT_REASONS[input.subjectType], { message: "Pick a reason", path: ["reason"] });

/** Who owns the reported thing, or an error when it isn't shown (any more). Returns the id reports are filed under. */
async function resolveSubject(db: D1Database, type: CommunitySubject, id: string) {
  if (type === "profile_images") {
    // Public pages know the image's file name, never the creator's id; reports are filed under the creator.
    const row = await db.prepare(`SELECT user_id FROM board_creator_profiles WHERE (photo_file=?1 AND photo_hidden_at IS NULL) OR (header_file=?1 AND header_hidden_at IS NULL) LIMIT 1`)
      .bind(id).first<{ user_id: string }>();
    if (!row) throw new ApplicationError("This image isn’t shown any more", 404);
    return { subjectId: row.user_id, owner: row.user_id };
  }
  if (type === "portfolio_item") {
    const row = await db.prepare("SELECT user_id FROM creator_portfolio_items WHERE id=? AND hidden_at IS NULL").bind(id).first<{ user_id: string }>();
    if (!row) throw new ApplicationError("This video isn’t shown any more", 404);
    return { subjectId: id, owner: row.user_id };
  }
  if (type === "testimonial") {
    const row = await db.prepare("SELECT user_id FROM board_collabs WHERE id=? AND status='confirmed' AND testimonial IS NOT NULL").bind(id).first<{ user_id: string }>();
    if (!row) throw new ApplicationError("This testimonial isn’t shown any more", 404);
    return { subjectId: id, owner: row.user_id };
  }
  const view = await collabForToken(db, id);
  if (!view) throw new ApplicationError("This link isn’t valid", 404);
  const owner = await collabOwner(db, view.id);
  return { subjectId: view.id, owner: owner!.user_id };
}

export async function reportCommunityContent(db: D1Database, raw: unknown, reporter: { key: string; userId: string | null }, now = Date.now()) {
  const input = communityReportSchema.parse(raw);
  const { subjectId, owner } = await resolveSubject(db, input.subjectType, input.subjectId);
  // A creator may flag a testimonial on their own profile; reporting your own video makes no sense.
  if (input.subjectType === "portfolio_item" && reporter.userId === owner) throw new ApplicationError("You can’t report your own video", 400);
  if (input.subjectType === "profile_images" && reporter.userId === owner) throw new ApplicationError("You can’t report your own images", 400);
  const inserted = await db.prepare(`INSERT OR IGNORE INTO community_reports (id, subject_type, subject_id, owner_user_id, reporter_key, reporter_user_id, reason, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), input.subjectType, subjectId, owner, reporter.key, reporter.userId, input.reason, input.details, now).run();
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM community_reports WHERE subject_type=? AND subject_id=? AND resolved_at IS NULL").bind(input.subjectType, subjectId).first<{ n: number }>())?.n ?? 0;
  return { counted: Boolean(inserted.meta.changes), firstReport: Boolean(inserted.meta.changes) && open === 1, subjectType: input.subjectType, reason: input.reason };
}

export interface QueueEntry {
  subjectType: CommunitySubject; subjectId: string; ownerName: string; ownerUserId: string;
  title: string; detail: string; link: string | null; firstReportAt: number;
  /** For profile_images: the creator's current files, hidden or not, so the admin sees what was reported. */
  images?: { photo: string | null; photoHidden: boolean; header: string | null; headerHidden: boolean };
  reports: { id: string; reason: string; reasonLabel: string; details: string; signedIn: boolean; createdAt: number }[];
}

const nameOf = (json: string | null) => { try { return String(JSON.parse(json ?? "{}").name || "Creator"); } catch { return "Creator"; } };

/** Open reports, one entry per reported thing, oldest first. */
export async function communityQueue(db: D1Database, limit = 100): Promise<QueueEntry[]> {
  const reports = (await db.prepare(`SELECT r.*, p.profile_json FROM community_reports r LEFT JOIN board_creator_profiles p ON p.user_id=r.owner_user_id
    WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT ?`).bind(limit * 5)
    .all<{ id: string; subject_type: CommunitySubject; subject_id: string; owner_user_id: string; reporter_user_id: string | null; reason: string; details: string; created_at: number; profile_json: string | null }>()).results;
  const entries = new Map<string, QueueEntry>();
  for (const report of reports) {
    const key = `${report.subject_type}:${report.subject_id}`;
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= limit) continue;
      entry = { subjectType: report.subject_type, subjectId: report.subject_id, ownerName: nameOf(report.profile_json), ownerUserId: report.owner_user_id, title: "", detail: "", link: null, firstReportAt: report.created_at, reports: [] };
      entries.set(key, entry);
    }
    entry.reports.push({ id: report.id, reason: report.reason, reasonLabel: reasonLabel(report.subject_type, report.reason), details: report.details, signedIn: Boolean(report.reporter_user_id), createdAt: report.created_at });
  }
  for (const entry of entries.values()) {
    if (entry.subjectType === "profile_images") {
      const brand = await ownBrand(db, entry.subjectId);
      const slug = await db.prepare("SELECT public_slug, searchable, share_id FROM board_creator_profiles WHERE user_id=?").bind(entry.subjectId)
        .first<{ public_slug: string | null; searchable: number; share_id: string }>();
      entry.title = "Profile photo and header";
      entry.detail = [brand.photo ? `photo${brand.photoHidden ? " (hidden)" : ""}` : "no photo", brand.header ? `header${brand.headerHidden ? " (hidden)" : ""}` : "no header"].join(" · ");
      entry.link = slug ? (slug.searchable && slug.public_slug ? `/ugc-creators/${slug.public_slug}` : `/creator-profile/${slug.share_id}`) : null;
      entry.images = { photo: brand.photo && `/api/admin/profile-media/${brand.photo.split("/").pop()}`, photoHidden: brand.photoHidden, header: brand.header && `/api/admin/profile-media/${brand.header.split("/").pop()}`, headerHidden: brand.headerHidden };
    } else if (entry.subjectType === "portfolio_item") {
      const item = await db.prepare("SELECT url, platform, title, hidden_at FROM creator_portfolio_items WHERE id=?").bind(entry.subjectId)
        .first<{ url: string; platform: string; title: string; hidden_at: number | null }>();
      entry.title = item?.title ?? "(deleted video)";
      entry.detail = item ? `Linked video · ${item.platform}${item.hidden_at ? " · hidden" : ""}` : "Deleted by the creator";
      entry.link = item?.url ?? null;
    } else {
      const collab = await db.prepare("SELECT company, job_title, recipient, status, testimonial FROM board_collabs WHERE id=?").bind(entry.subjectId)
        .first<{ company: string; job_title: string; recipient: string; status: string; testimonial: string | null }>();
      entry.title = entry.subjectType === "testimonial" ? (collab?.testimonial ? `“${collab.testimonial}”` : "(testimonial removed)") : (collab?.job_title ?? "(request)");
      entry.detail = collab ? `${collab.company} → ${entry.ownerName} · ${collab.job_title} · ${collab.status} · sent to ${collab.recipient}` : "";
    }
  }
  return [...entries.values()];
}

export async function openCommunityReportCount(db: D1Database) {
  return (await db.prepare("SELECT COUNT(DISTINCT subject_type || ':' || subject_id) AS n FROM community_reports WHERE resolved_at IS NULL").first<{ n: number }>())?.n ?? 0;
}

const ACTIONS = {
  portfolio_item: ["hide", "keep"],
  testimonial: ["revoke", "remove_text", "keep"],
  collab_request: ["cancel", "keep"],
  profile_images: ["hide_photo", "hide_header", "hide_both", "keep"],
} as const satisfies Record<CommunitySubject, readonly string[]>;

export const communityActionSchema = z.object({
  subjectType: z.enum(SUBJECTS),
  subjectId: z.string().min(1).max(100),
  action: z.string(),
  note: z.string().trim().max(500).default(""),
}).refine(input => (ACTIONS[input.subjectType] as readonly string[]).includes(input.action), { message: "Unknown action", path: ["action"] });

/** An admin's decision on a reported thing. */
export async function actOnCommunityReport(db: D1Database, raw: unknown, admin: string, options: { send: CollabMailer; now?: number }) {
  const input = communityActionSchema.parse(raw);
  const now = options.now ?? Date.now();
  let mail: { to: string; subject: string; body: string } | null = null;
  const note = input.note || null;
  if (input.subjectType === "portfolio_item" && input.action === "hide") {
    const item = await setItemHidden(db, input.subjectId, true, note ?? "Hidden after a report.", now);
    const email = (await db.prepare("SELECT email FROM users WHERE id=?").bind(item.user_id).first<{ email: string }>())?.email;
    if (email) mail = { to: email, subject: "A video in your portfolio was hidden", body: `We hid “${item.title}” from your profile after a report.${note ? `\n\n${note}` : ""}\n\nIt no longer shows on any page. You can delete it, or reply to this email if you think this is a mistake.` };
  } else if (input.subjectType === "profile_images" && input.action !== "keep") {
    const kinds = input.action === "hide_both" ? ["photo", "header"] as const : input.action === "hide_photo" ? ["photo"] as const : ["header"] as const;
    for (const kind of kinds) await hideProfileImage(db, input.subjectId, kind, now);
    const email = (await db.prepare("SELECT email FROM users WHERE id=?").bind(input.subjectId).first<{ email: string }>())?.email;
    const what = kinds.length === 2 ? "your profile photo and header image" : kinds[0] === "photo" ? "your profile photo" : "your header image";
    if (email) mail = { to: email, subject: "An image on your profile was hidden", body: `We hid ${what} after a report.${note ? `\n\n${note}` : ""}\n\nYour profile now shows the default instead. You can upload a different image from your profile page, or reply to this email if you think this is a mistake.` };
  } else if (input.subjectType !== "portfolio_item" && input.subjectType !== "profile_images" && input.action !== "keep") {
    const owner = await collabOwner(db, input.subjectId);
    if (!owner) throw new ApplicationError("Not found", 404);
    if (input.action === "remove_text") {
      await removeTestimonial(db, input.subjectId);
      mail = { to: owner.email, subject: `We removed the testimonial from ${owner.company}`, body: `The confirmation from ${owner.company} for “${owner.job_title}” still counts as verified work, but we removed the testimonial text after a report.${note ? `\n\n${note}` : ""}` };
    } else {
      await revokeCollab(db, input.subjectId, note ?? "Removed after a report.", now);
      mail = input.action === "cancel"
        ? { to: owner.email, subject: `Your request to ${owner.company} was cancelled`, body: `We cancelled your confirmation request to ${owner.company} for “${owner.job_title}” after the brand reported it.${note ? `\n\n${note}` : ""}` }
        : { to: owner.email, subject: `A verified job was removed from your profile`, body: `We removed the confirmation from ${owner.company} for “${owner.job_title}” after a report. It no longer counts or shows anywhere.${note ? `\n\n${note}` : ""}` };
    }
  }
  await db.prepare("UPDATE community_reports SET resolved_at=?, resolution=?, resolved_by=? WHERE subject_type=? AND subject_id=? AND resolved_at IS NULL")
    .bind(now, input.action, admin, input.subjectType, input.subjectId).run();
  if (mail) await options.send(moderationEmail(mail)).catch(error => console.error("Moderation email failed", error));
}
