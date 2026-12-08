import type { D1Database } from "@/cloudflare-env";
import { escape, shell, unsubscribeHeaders } from "@/lib/email-list/emails";
import { emailPlainText } from "@/lib/email/delivery";
import { PUBLIC_CREATOR } from "./profiles";
import { VISIBLE } from "./search";

// Invite to apply (docs/job-board.md, "Invite to apply"). A brand with a live listing invites a creator who is listed in
// the directory and hasn't turned invites off. The creator gets one email from ugc.community about that listing; the
// brand never sees their address. Limits keep it from turning into spam: 10 invites per listing, one per creator per
// listing, and a creator receives at most 3 a week (the rest wait their turn). The 10-minute cron sends them.

const DAY = 86400_000;
export const INVITE_LIMITS = { perListing: 10, perCreatorPerWeek: 3 } as const;
const BATCH = 20;
const NOREPLY = { email: "noreply@ugc.community", name: "ugc.community" };
const encoder = new TextEncoder();

export class InviteError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

// --- Signed links in the invite email: the token is the invite id and an HMAC of it, so nothing secret is stored. ---
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, inviteId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`invite:${inviteId}`))).slice(0, 32);
}
export async function inviteToken(secret: string, inviteId: string) {
  if (!secret) throw new Error("Invite links need a signing secret");
  return `${inviteId}.${await signature(secret, inviteId)}`;
}
async function verifyInviteToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[a-zA-Z0-9-]{1,64}$/.test(id)) return null;
  const expected = await signature(secret, id);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? id : null;
}

export interface InviteLink { inviteId: string; company: string; title: string; invitesOff: boolean; reported: boolean }
/** What the invite email's settings page shows, or null when the token isn't ours. */
export async function inviteFor(db: D1Database, secret: string, token: string | null | undefined): Promise<InviteLink | null> {
  const id = await verifyInviteToken(secret, token);
  if (!id) return null;
  const row = await db.prepare(`SELECT i.id, i.reported_at, j.company, j.title, COALESCE(p.invites_off, 0) AS invites_off FROM board_invites i
    JOIN board_jobs j ON j.id=i.job_id LEFT JOIN board_creator_profiles p ON p.user_id=i.creator_user_id WHERE i.id=?`).bind(id)
    .first<{ id: string; reported_at: string | null; company: string; title: string; invites_off: number }>();
  return row ? { inviteId: row.id, company: row.company, title: row.title, invitesOff: row.invites_off === 1, reported: Boolean(row.reported_at) } : null;
}
/** Turns invites off (or back on) for the creator an invite went to. */
export async function setInvitesOffByToken(db: D1Database, secret: string, token: string | null | undefined, off: boolean) {
  const id = await verifyInviteToken(secret, token);
  if (!id) return false;
  const result = await db.prepare("UPDATE board_creator_profiles SET invites_off=? WHERE user_id=(SELECT creator_user_id FROM board_invites WHERE id=?)").bind(off ? 1 : 0, id).run();
  return (result.meta?.changes ?? 0) > 0;
}
export const INVITE_REPORT_REASONS = { not_relevant: "Not relevant to my work", spam: "Spam or too many invites", scam: "Looks like a scam" } as const;
export type InviteReportReason = keyof typeof INVITE_REPORT_REASONS;
/** Marks an invite reported. Returns the listing it was for, the first time only (for the admin email). */
export async function reportInviteByToken(db: D1Database, secret: string, token: string | null | undefined, reason: InviteReportReason, now = new Date().toISOString()) {
  const id = await verifyInviteToken(secret, token);
  if (!id) return null;
  const result = await db.prepare("UPDATE board_invites SET reported_at=?, report_reason=? WHERE id=? AND reported_at IS NULL").bind(now, reason, id).run();
  if (!(result.meta?.changes ?? 0)) return null;
  return db.prepare("SELECT j.id, j.company, j.title FROM board_invites i JOIN board_jobs j ON j.id=i.job_id WHERE i.id=?").bind(id).first<{ id: string; company: string; title: string }>();
}

// --- Who can invite whom ---

export interface InvitableListing { id: string; title: string; company: string; invitesLeft: number; invited: boolean; applied: boolean }

/** The live listings this user posted, and for each whether they can still invite this creator to it. */
export async function invitableListings(db: D1Database, brandUserId: string, creatorUserId: string, now = new Date().toISOString()) {
  if (brandUserId === creatorUserId) return [];
  const blocked = await db.prepare("SELECT 1 FROM board_invite_blocks WHERE user_id=?").bind(brandUserId).first();
  if (blocked) return [];
  const rows = await db.prepare(`SELECT j.id, j.title, j.company,
      (SELECT COUNT(*) FROM board_invites i WHERE i.job_id=j.id) AS used,
      EXISTS (SELECT 1 FROM board_invites i WHERE i.job_id=j.id AND i.creator_user_id=?) AS invited,
      EXISTS (SELECT 1 FROM board_applications a WHERE a.job_id=j.id AND a.user_id=?) AS applied
    FROM board_jobs j WHERE j.submitter_user_id=? AND ${VISIBLE} ORDER BY j.published_at DESC LIMIT 20`)
    .bind(creatorUserId, creatorUserId, brandUserId, now).all<{ id: string; title: string; company: string; used: number; invited: number; applied: number }>();
  return rows.results.map(row => ({ id: row.id, title: row.title, company: row.company, invitesLeft: Math.max(0, INVITE_LIMITS.perListing - row.used), invited: row.invited === 1, applied: row.applied === 1 }));
}

/** Whether a listed creator takes invites at all. */
export async function creatorTakesInvites(db: D1Database, creatorUserId: string) {
  const row = await db.prepare(`SELECT p.invites_off ${PUBLIC_CREATOR} AND p.user_id=?`).bind(creatorUserId).first<{ invites_off: number }>();
  return row ? row.invites_off === 0 : false;
}

/**
 * Creates an invite and queues it. The creator's weekly cap decides when it goes out: right away (next cron run) when
 * they got fewer than 3 in the last 7 days, otherwise when the oldest of those is a week old.
 */
export async function createInvite(db: D1Database, input: { brandUserId: string; creatorSlug: string; jobId: string }, now = new Date()) {
  const creator = await db.prepare(`SELECT p.user_id, p.invites_off ${PUBLIC_CREATOR} AND p.public_slug=?`).bind(input.creatorSlug).first<{ user_id: string; invites_off: number }>();
  if (!creator) throw new InviteError("This creator isn’t listed in the directory", 404);
  if (creator.invites_off) throw new InviteError("This creator has turned invites off", 409);
  const listing = (await invitableListings(db, input.brandUserId, creator.user_id, now.toISOString())).find(row => row.id === input.jobId);
  if (!listing) throw new InviteError("You can invite creators to your own live listings", 403);
  if (listing.applied) throw new InviteError("They already applied to this listing", 409);
  if (listing.invited) throw new InviteError("You already invited them to this listing", 409);
  if (!listing.invitesLeft) throw new InviteError(`Each listing can send ${INVITE_LIMITS.perListing} invites`, 429);

  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  // Invites to this creator already sent or queued in the window, oldest first: the next free slot is when the
  // perCreatorPerWeek-th most recent of them turns a week old.
  const slots = (await db.prepare(`SELECT COALESCE(sent_at, send_after) AS at FROM board_invites WHERE creator_user_id=? AND failed_at IS NULL
    AND COALESCE(sent_at, send_after)>=? ORDER BY at DESC`).bind(creator.user_id, weekAgo).all<{ at: string }>()).results;
  const sendAfter = slots.length < INVITE_LIMITS.perCreatorPerWeek ? now.toISOString()
    : new Date(Date.parse(slots[INVITE_LIMITS.perCreatorPerWeek - 1].at) + 7 * DAY).toISOString();
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO board_invites (id, job_id, creator_user_id, brand_user_id, created_at, send_after) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(id, input.jobId, creator.user_id, input.brandUserId, now.toISOString(), sendAfter).run();
  return { id, queued: sendAfter > now.toISOString(), invitesLeft: listing.invitesLeft - 1 };
}

// --- The email ---

export interface InviteEmailInput {
  creatorName: string; company: string; title: string; pay: string; deliverables: string; closingAt: string | null;
  jobUrl: string; settingsUrl: string; origin: string;
}
const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
export function inviteSubject(company: string, title: string) {
  const short = title.length > 70 ? `${title.slice(0, 69).trimEnd()}…` : title;
  return `${company} invited you to apply: ${short}`.replace(/[\r\n]+/g, " ");
}
export function inviteEmail(input: InviteEmailInput) {
  const closes = input.closingAt ? new Date(input.closingAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null;
  const row = (label: string, value: string) => `<tr><td style="padding:6px 0;font-size:13px;color:#625850;width:110px;vertical-align:top">${label}</td><td style="padding:6px 0;font-size:14px;color:#1A1614">${escape(value)}</td></tr>`;
  const inner = `<tr><td style="padding:32px 36px 8px">
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">Hi ${escape(first(input.creatorName))},</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6"><strong>${escape(input.company)}</strong> saw your profile in the ugc.community creator directory and invited you to apply to their listing.</p>
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#1A1614">${escape(input.title)}</h1>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px">${row("Pay", input.pay)}${row("Deliverables", input.deliverables)}${closes ? row("Closes", closes) : ""}</table>
<p style="margin:0 0 28px"><a href="${input.jobUrl}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#1A1614;color:#FFFFFF;font-weight:500;font-size:14px;text-decoration:none">See the job and apply</a></p>
<p style="margin:0 0 24px;font-size:13px;line-height:1.6;color:#625850">Not interested? You don’t need to reply. ${escape(input.company)} can’t see your email address, and they only hear from you if you apply.</p>
</td></tr>`;
  const footer = `You got this because your profile is listed in the ugc.community creator directory and takes invites.
<a href="${input.settingsUrl}" style="color:#625850">Turn off invites or report this one</a>.`;
  const html = shell(inner, footer);
  return { subject: inviteSubject(input.company, input.title), html, text: emailPlainText(html) };
}

// --- Cron: send the invites that are due ---

/** An unsent invite is still worth sending: the listing is live, the creator is still listed, takes invites and hasn't
 * applied meanwhile, and the brand wasn't blocked after inviting. Binds: now. Aliases i, j, p, u. */
const STILL_WANTED = `j.status='published' AND (j.closing_at IS NULL OR j.closing_at>?) AND p.searchable=1 AND p.invites_off=0 AND u.status='active'
  AND NOT EXISTS (SELECT 1 FROM board_invite_blocks b WHERE b.user_id=i.brand_user_id)
  AND NOT EXISTS (SELECT 1 FROM board_applications a WHERE a.job_id=i.job_id AND a.user_id=i.creator_user_id)`;

type Send = (message: { to: string; from: { email: string; name: string }; subject: string; html: string; text: string; headers: Record<string, string> }) => Promise<unknown>;
interface DueInvite { id: string; job_id: string; email: string; profile_json: string; company: string; title: string; compensation_text: string; deliverables: string; closing_at: string | null }

export async function sendDueInvites(db: D1Database, send: Send, options: { secret: string; origin?: string }, now = new Date()) {
  const origin = (options.origin || "https://ugc.community").replace(/\/$/, "");
  const iso = now.toISOString();
  const due = (await db.prepare(`SELECT i.id, i.job_id, u.email, p.profile_json, j.company, j.title, j.compensation_text, j.deliverables, j.closing_at
    FROM board_invites i JOIN board_jobs j ON j.id=i.job_id JOIN board_creator_profiles p ON p.user_id=i.creator_user_id JOIN users u ON u.id=i.creator_user_id
    WHERE i.sent_at IS NULL AND i.failed_at IS NULL AND i.send_after<=? AND ${STILL_WANTED}
    ORDER BY i.send_after LIMIT ?`).bind(iso, iso, BATCH).all<DueInvite>()).results;
  let sent = 0, failed = 0;
  for (const row of due) {
    // Claim first, so an overlapping run can't send it twice.
    const claim = await db.prepare("UPDATE board_invites SET sent_at=? WHERE id=? AND sent_at IS NULL").bind(iso, row.id).run();
    if (!(claim.meta?.changes ?? 0)) continue;
    try {
      const token = await inviteToken(options.secret, row.id);
      const name = (JSON.parse(row.profile_json) as { name?: string }).name ?? "";
      const settingsUrl = `${origin}/email/invites?token=${encodeURIComponent(token)}`;
      const content = inviteEmail({
        creatorName: name, company: row.company, title: row.title, pay: row.compensation_text, deliverables: row.deliverables, closingAt: row.closing_at,
        jobUrl: `${origin}/jobs/${encodeURIComponent(row.job_id)}?utm_source=ugc.community&utm_medium=email&utm_campaign=invite`, settingsUrl, origin,
      });
      await send({ to: row.email, from: NOREPLY, headers: { ...unsubscribeHeaders(`${origin}/api/job-board/invites/settings?token=${encodeURIComponent(token)}`), "X-Invite-ID": row.id }, ...content });
      sent++;
    } catch (error) {
      await db.prepare("UPDATE board_invites SET sent_at=NULL, failed_at=? WHERE id=?").bind(iso, row.id).run();
      console.warn("Invite email failed", row.id, error instanceof Error ? error.message : error);
      failed++;
    }
  }
  return { due: due.length, sent, failed };
}

/** Due invites that are no longer wanted (see STILL_WANTED) are dropped, so they stop holding the creator's weekly slots. */
export async function dropStaleInvites(db: D1Database, now = new Date()) {
  const iso = now.toISOString();
  await db.prepare(`UPDATE board_invites SET failed_at=? WHERE sent_at IS NULL AND failed_at IS NULL AND send_after<=? AND id NOT IN (
    SELECT i.id FROM board_invites i JOIN board_jobs j ON j.id=i.job_id JOIN board_creator_profiles p ON p.user_id=i.creator_user_id
    JOIN users u ON u.id=i.creator_user_id WHERE ${STILL_WANTED})`).bind(iso, iso, iso).run();
}

// --- Admin ---

export interface InviteActivity {
  jobId: string; company: string; title: string; brandUserId: string; invites: number; sent: number; queued: number; reported: number; applied: number;
  lastInviteAt: string; spamScore: number | null; flagged: boolean; reviewError: string | null; blocked: boolean;
}
/** Listings that sent invites, most recent first, with Jev's latest review and whether the brand is blocked. */
export async function inviteActivity(db: D1Database, limit = 100) {
  const rows = await db.prepare(`SELECT i.job_id, j.company, j.title, MAX(i.brand_user_id) AS brand_user_id, COUNT(*) AS invites,
      SUM(CASE WHEN i.sent_at IS NOT NULL AND i.failed_at IS NULL THEN 1 ELSE 0 END) AS sent,
      SUM(CASE WHEN i.sent_at IS NULL AND i.failed_at IS NULL THEN 1 ELSE 0 END) AS queued,
      SUM(CASE WHEN i.reported_at IS NOT NULL THEN 1 ELSE 0 END) AS reported,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM board_applications a WHERE a.job_id=i.job_id AND a.user_id=i.creator_user_id) THEN 1 ELSE 0 END) AS applied,
      MAX(i.created_at) AS last_invite_at, r.spam_score, r.flagged, r.error, MAX(b.user_id IS NOT NULL) AS blocked
    FROM board_invites i JOIN board_jobs j ON j.id=i.job_id LEFT JOIN board_invite_reviews r ON r.job_id=i.job_id
    LEFT JOIN board_invite_blocks b ON b.user_id=i.brand_user_id
    GROUP BY i.job_id ORDER BY r.flagged DESC, MAX(i.created_at) DESC LIMIT ?`).bind(limit)
    .all<{ job_id: string; company: string; title: string; brand_user_id: string; invites: number; sent: number; queued: number; reported: number; applied: number; last_invite_at: string; spam_score: number | null; flagged: number | null; error: string | null; blocked: number }>();
  return rows.results.map((row): InviteActivity => ({
    jobId: row.job_id, company: row.company, title: row.title, brandUserId: row.brand_user_id, invites: row.invites, sent: row.sent, queued: row.queued,
    reported: row.reported, applied: row.applied, lastInviteAt: row.last_invite_at, spamScore: row.spam_score, flagged: row.flagged === 1, reviewError: row.error, blocked: row.blocked === 1,
  }));
}
/** Stops a brand from inviting (queued invites are dropped by the next cron run), or lets it invite again. */
export async function setInviteBlock(db: D1Database, userId: string, blocked: boolean, reason = "", now = new Date().toISOString()) {
  if (blocked) await db.prepare("INSERT INTO board_invite_blocks (user_id, created_at, reason) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET reason=excluded.reason").bind(userId, now, reason.slice(0, 500)).run();
  else await db.prepare("DELETE FROM board_invite_blocks WHERE user_id=?").bind(userId).run();
}
