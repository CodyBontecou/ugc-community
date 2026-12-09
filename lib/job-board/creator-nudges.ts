import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders, LIST_SENDER } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";

// Creator nudges: two one-time emails that help a new creator get found by brands.
// - "profile": 3 days after sign-up, to an account with no creator profile that isn't a brand.
// - "showcase": 3 days after the profile was first saved, if it still has no photo or no portfolio videos.
// Each goes once per account (creator_nudges); the footer turns both off (creator_nudge_optouts).
// Links carry utm_campaign=creator-profile / creator-showcase. Whether they work: profiles saved, and photos or
// portfolio items added, after creator_nudges.sent_at (see the PR for the queries).

const DAY = 86400_000;
export const NUDGE_AFTER_DAYS = 3;
/** An account or profile older than this when the sweep first sees it gets no email: the nudge is for new creators. */
export const NUDGE_WINDOW_DAYS = 30;
const BATCH = 10;
export type NudgeKind = "profile" | "showcase";
const CAMPAIGN: Record<NudgeKind, string> = { profile: "creator-profile", showcase: "creator-showcase" };
const encoder = new TextEncoder();

// --- Signed opt-out links: the token is the user id and an HMAC of it, so nothing secret is stored. ---
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, userId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`creator-nudges:${userId}`))).slice(0, 32);
}
export async function nudgeToken(secret: string, userId: string) {
  if (!secret) throw new Error("Creator nudge links need a signing secret");
  return `${userId}.${await signature(secret, userId)}`;
}
/** The user id a token is for, or null when we didn't sign it. */
export async function verifyNudgeToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const at = token.lastIndexOf(".");
  const userId = token.slice(0, at), sig = token.slice(at + 1);
  if (at < 1 || !sig || !/^[a-zA-Z0-9_-]{1,64}$/.test(userId)) return null;
  const expected = await signature(secret, userId);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? userId : null;
}
/** The account a token is for, for the opt-out page. */
export async function nudgeAccountFor(db: D1Database, secret: string, token: string | null | undefined) {
  const userId = await verifyNudgeToken(secret, token);
  if (!userId) return null;
  const row = await db.prepare(`SELECT u.email, o.created_at AS optedOutAt FROM users u LEFT JOIN creator_nudge_optouts o ON o.user_id=u.id WHERE u.id=?`)
    .bind(userId).first<{ email: string; optedOutAt: string | null }>();
  return row ? { userId, email: row.email, optedOut: Boolean(row.optedOutAt) } : null;
}
export async function optOutOfNudges(db: D1Database, secret: string, token: string | null | undefined, now = new Date().toISOString()) {
  const found = await nudgeAccountFor(db, secret, token);
  if (!found) return false;
  await db.prepare("INSERT OR IGNORE INTO creator_nudge_optouts (user_id, created_at) VALUES (?, ?)").bind(found.userId, now).run();
  return true;
}
export async function optBackIntoNudges(db: D1Database, secret: string, token: string | null | undefined) {
  const found = await nudgeAccountFor(db, secret, token);
  if (!found) return false;
  await db.prepare("DELETE FROM creator_nudge_optouts WHERE user_id=?").bind(found.userId).run();
  return true;
}

// --- The emails ---
/** Adds the campaign parameters before any #fragment, where they still reach the server. */
const utm = (url: string, kind: NudgeKind, content: string) => {
  const [path, hash] = url.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}utm_source=email&utm_medium=email&utm_campaign=${CAMPAIGN[kind]}&utm_content=${content}${hash ? `#${hash}` : ""}`;
};
const button = (href: string, label: string) => `<p style="margin:0 0 24px"><a href="${escape(href)}" style="display:inline-block;padding:12px 20px;background:#1A1614;color:#FFFFFF;border-radius:6px;text-decoration:none;font-weight:600">${label}</a></p>`;
const brandLine = `<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>`;
const list = (items: string[]) => `<ul style="margin:0 0 22px;padding-left:20px">${items.map(item => `<li style="margin:0 0 8px"><div>${item}</div></li>`).join("")}</ul>`;
const footer = (optOutUrl: string, postalAddress: string) => `You got this because you signed up at ugc.community. We send at most two of these tips, once each. <a href="${escape(optOutUrl)}" style="color:#625850">Turn these emails off</a>.<br>${escape(postalAddress)}`;
const greeting = (name: string) => {
  const first = name.trim().split(/\s+/)[0];
  return first && first.length <= 30 && !first.includes("@") ? `Hi ${escape(first)},` : "Hi,";
};

export interface NudgeEmailBase { name: string; origin: string; optOutUrl: string; postalAddress: string }

/** "Create your creator profile": the account has none. openJobs is how many listings take applications now. */
export function profileNudgeEmail(input: NudgeEmailBase & { openJobs: number }) {
  const url = utm(`${input.origin}/apply-profile`, "profile", "create");
  const jobs = input.openJobs > 1 ? ` There are <strong>${input.openJobs.toLocaleString("en-US")} open UGC jobs</strong> on the board right now.` : "";
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
${brandLine}
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">It’s time to create your creator profile</h1>
<p style="margin:0 0 16px">${greeting(input.name)}</p>
<p style="margin:0 0 16px">You signed up for ugc.community a few days ago, but you haven’t made your creator profile yet. It’s what brands see when you apply, and it’s how they find you in the creator directory.${jobs}</p>
${list([
  "<strong>Apply in one click.</strong> Your profile goes with every application, so you don’t rewrite your pitch each time.",
  "<strong>Get found.</strong> List yourself in the creator directory and brands can reach you without a job post.",
  "<strong>Takes about 5 minutes.</strong> Write a few lines about what you make, and we draft the rest for you to edit.",
])}
${button(url, "Create my profile")}
<p style="margin:0;color:#625850">Signed up as a brand? You can ignore this.</p>
</td></tr>`;
  const html = shell(inner, footer(input.optOutUrl, input.postalAddress));
  return { subject: "Create your creator profile so brands can find you", html, text: emailPlainText(html) };
}

export interface ShowcaseGaps { photo: boolean; header: boolean; videos: boolean }

/** "Add your photo and videos": the profile is missing a photo, portfolio videos, or both. */
export function showcaseNudgeEmail(input: NudgeEmailBase & { missing: ShowcaseGaps; profileUrl: string | null }) {
  const { missing } = input;
  const look = utm(`${input.origin}/apply-profile#brand-kit-heading`, "showcase", "photo");
  const portfolio = utm(`${input.origin}/dashboard/portfolio`, "showcase", "videos");
  const steps: string[] = [];
  if (missing.videos) steps.push(`<strong>Add 3–5 of your best videos.</strong> Paste TikTok, Instagram, YouTube or Vimeo links and they show as a grid on your profile. Brands hire from work they can watch. <a href="${escape(portfolio)}" style="color:#1A1614">Add videos</a>`);
  if (missing.photo) steps.push(`<strong>Add a profile photo.</strong> A clear photo of you puts a face to your applications and your directory card. <a href="${escape(look)}" style="color:#1A1614">Add a photo</a>`);
  if (missing.header) steps.push(`<strong>Add a header image</strong>, like a still from your work or a flat lay, so your page looks like yours.${missing.photo ? "" : ` <a href="${escape(look)}" style="color:#1A1614">Add a header</a>`}`);
  const [primary, label] = missing.videos ? [portfolio, "Add my videos"] : [look, "Add my photo"];
  const subject = missing.videos && missing.photo ? "Add your photo and videos to get picked by brands"
    : missing.videos ? "Add your best videos to get picked by brands" : "Add a photo to get picked by brands";
  const see = input.profileUrl ? `<p style="margin:0;color:#625850"><a href="${escape(utm(input.profileUrl, "showcase", "profile"))}" style="color:#625850">See your profile as brands see it</a></p>` : "";
  const inner = `<tr><td style="padding:36px 36px 28px;font-size:15px;line-height:1.55;color:#292524">
${brandLine}
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1A1614">Help brands pick you</h1>
<p style="margin:0 0 16px">${greeting(input.name)}</p>
<p style="margin:0 0 16px">Thanks for making your creator profile. When brands look through applications, they decide quickly, and they decide from what they can see. A profile with your face and your past videos gives you a much better shot than text alone.</p>
${list(steps)}
${button(primary, label)}
${see}
</td></tr>`;
  const html = shell(inner, footer(input.optOutUrl, input.postalAddress));
  return { subject, html, text: emailPlainText(html) };
}

// --- Who is due ---
/** Not a brand: never chose the brand dashboard and never posted a listing (by account or by address). */
const NOT_A_BRAND = `NOT (u.role='brand' AND u.role_chosen_at IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM board_jobs j WHERE j.submitter_user_id=u.id OR lower(j.submitter_email)=lower(u.email))`;
/** Active, verified, and hasn't turned these off, or unsubscribed from any of our lists ("Stop all email" does that). */
const CAN_EMAIL = `u.status='active' AND u.email_verified=1
  AND NOT EXISTS (SELECT 1 FROM creator_nudge_optouts o WHERE o.user_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM email_subscribers s WHERE lower(s.email)=lower(u.email) AND s.status='unsubscribed')`;
const notSent = (kind: NudgeKind) => `NOT EXISTS (SELECT 1 FROM creator_nudges n WHERE n.user_id=u.id AND n.kind='${kind}')`;

type DueProfile = { id: string; email: string; name: string; display_name: string | null };
type DueShowcase = DueProfile & { profile_json: string; photo_file: string | null; header_file: string | null; public_slug: string | null; searchable: number; share_id: string; videos: number };

export async function dueProfileNudges(db: D1Database, now = new Date()) {
  // users.created_at is epoch milliseconds.
  return (await db.prepare(`SELECT u.id, u.email, u.name, u.display_name FROM users u
    WHERE ${CAN_EMAIL} AND ${NOT_A_BRAND} AND ${notSent("profile")}
      AND u.created_at<=?1 AND u.created_at>?2
      AND NOT EXISTS (SELECT 1 FROM board_creator_profiles p WHERE p.user_id=u.id)
    ORDER BY u.created_at LIMIT ${BATCH}`)
    .bind(now.getTime() - NUDGE_AFTER_DAYS * DAY, now.getTime() - NUDGE_WINDOW_DAYS * DAY).all<DueProfile>()).results;
}

export async function dueShowcaseNudges(db: D1Database, now = new Date()) {
  // Moderation-hidden photos and portfolio items count as missing: brands don't see them.
  return (await db.prepare(`SELECT u.id, u.email, u.name, u.display_name, p.profile_json, p.public_slug, p.searchable, p.share_id,
      CASE WHEN p.photo_hidden_at IS NULL THEN p.photo_file END AS photo_file, CASE WHEN p.header_hidden_at IS NULL THEN p.header_file END AS header_file,
      (SELECT COUNT(*) FROM creator_portfolio_items i WHERE i.user_id=u.id AND i.hidden_at IS NULL) AS videos
    FROM board_creator_profiles p JOIN users u ON u.id=p.user_id
    WHERE ${CAN_EMAIL} AND ${notSent("showcase")}
      AND p.created_at<=?1 AND p.created_at>?2
      AND (p.photo_file IS NULL OR p.photo_hidden_at IS NOT NULL
        OR NOT EXISTS (SELECT 1 FROM creator_portfolio_items i WHERE i.user_id=u.id AND i.hidden_at IS NULL))
    ORDER BY p.created_at LIMIT ${BATCH}`)
    .bind(new Date(now.getTime() - NUDGE_AFTER_DAYS * DAY).toISOString(), new Date(now.getTime() - NUDGE_WINDOW_DAYS * DAY).toISOString()).all<DueShowcase>()).results;
}

// --- The sweep ---
export interface NudgeSend { (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }): Promise<unknown> }

const nameOf = (row: DueProfile, profileJson?: string) => {
  if (profileJson) { try { const name = (JSON.parse(profileJson) as { name?: string }).name; if (name?.trim()) return name; } catch { /* fall through */ } }
  return row.display_name?.trim() || row.name || "";
};

/**
 * Sends the nudges that are due, up to a batch of each kind per run. A row is claimed before sending (overlapping cron
 * runs never send twice) and released if the send fails, so the next run tries again.
 */
export async function sendDueCreatorNudges(db: D1Database, send: NudgeSend, options: { secret: string; postalAddress: string; origin?: string }, now = new Date()) {
  if (!options.secret || !options.postalAddress.trim()) return { profile: 0, showcase: 0, failed: 0, status: "not-configured" as const };
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, ""), iso = now.toISOString();
  const [profiles, showcases] = await Promise.all([dueProfileNudges(db, now), dueShowcaseNudges(db, now)]);
  if (!profiles.length && !showcases.length) return { profile: 0, showcase: 0, failed: 0, status: "none-due" as const };
  const sent = { profile: 0, showcase: 0 };
  let failed = 0;
  const openJobs = profiles.length ? Number((await db.prepare("SELECT COUNT(*) AS n FROM board_jobs WHERE status='published' AND (closing_at IS NULL OR closing_at>?)").bind(iso).first<{ n: number }>())?.n || 0) : 0;

  async function deliver(kind: NudgeKind, row: DueProfile, build: (base: NudgeEmailBase) => { subject: string; html: string; text: string }) {
    const claimed = await db.prepare("INSERT OR IGNORE INTO creator_nudges (user_id, kind, sent_at) VALUES (?, ?, ?)").bind(row.id, kind, iso).run();
    if (!claimed.meta.changes) return;
    try {
      const token = await nudgeToken(options.secret, row.id);
      const content = build({ name: "", origin, optOutUrl: `${origin}/email/creator-tips?token=${encodeURIComponent(token)}`, postalAddress: options.postalAddress });
      await send({ to: row.email, from: LIST_SENDER, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/creator-nudges?token=${encodeURIComponent(token)}`), "X-Creator-Nudge": kind }, ...content });
      sent[kind]++;
    } catch (error) {
      failed++;
      console.error("Creator nudge failed", kind, row.id, error instanceof Error ? error.message : error);
      await db.prepare("DELETE FROM creator_nudges WHERE user_id=? AND kind=?").bind(row.id, kind).run();
    }
  }

  for (const row of profiles) await deliver("profile", row, base => profileNudgeEmail({ ...base, name: nameOf(row), openJobs }));
  for (const row of showcases) {
    const profileUrl = row.searchable && row.public_slug ? `${origin}/ugc-creators/${row.public_slug}` : `${origin}/creator-profile/${row.share_id}`;
    await deliver("showcase", row, base => showcaseNudgeEmail({ ...base, name: nameOf(row, row.profile_json), profileUrl,
      missing: { photo: !row.photo_file, header: !row.header_file, videos: !row.videos } }));
  }
  return { ...sent, failed, status: "ran" as const };
}
