import { z } from "zod";
import type { D1Database } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { confirmationReminderEmail, confirmationRequestEmail, confirmedEmail, declinedEmail, type CollabMailer } from "./collab-email";

/**
 * Verified work (docs/specs/phase-1-portfolio-and-verified-work.md, part B). A creator asks the address that received
 * their application whether it hired them. "Verified" means exactly that: that address confirmed the hire.
 */

export const COLLAB_LIMITS = { maxOpen: 5, expiryDays: 14, reminderDays: 7, noteMax: 280, testimonialMax: 280 } as const;
const DAY = 86_400_000;

export type CollabStatus = "requested" | "confirmed" | "declined" | "expired" | "withdrawn" | "revoked";

interface Row {
  id: string; application_id: string; user_id: string; job_id: string; company: string; job_title: string; recipient: string;
  status: CollabStatus; creator_note: string | null; token_hash: string; reminder_token_hash: string | null; expires_at: number; reminded_at: number | null;
  decided_at: number | null; testimonial: string | null; testimonial_name: string | null; testimonial_role: string | null;
  show_company: number; hidden_by_creator: number; portfolio_item_id: string | null; revoked_note: string | null; created_at: number;
}

export interface CreatorCollab {
  id: string; applicationId: string; company: string; jobTitle: string; status: CollabStatus;
  createdAt: number; expiresAt: number; remindedAt: number | null; decidedAt: number | null;
  testimonial: string | null; testimonialName: string | null; testimonialRole: string | null;
  showCompany: boolean; hidden: boolean; portfolioItemId: string | null; revokedNote: string | null;
}

export interface PublicCollab { id: string; company: string; companyHidden: boolean; jobTitle: string; decidedAt: number; testimonial: string | null; byline: string | null }

const toCreator = (row: Row): CreatorCollab => ({
  id: row.id, applicationId: row.application_id, company: row.company, jobTitle: row.job_title, status: row.status,
  createdAt: row.created_at, expiresAt: row.expires_at, remindedAt: row.reminded_at, decidedAt: row.decided_at,
  testimonial: row.testimonial, testimonialName: row.testimonial_name, testimonialRole: row.testimonial_role,
  showCompany: Boolean(row.show_company), hidden: Boolean(row.hidden_by_creator), portfolioItemId: row.portfolio_item_id, revokedNote: row.revoked_note,
});

export const byline = (row: { testimonial_name: string | null; testimonial_role: string | null }) =>
  [row.testimonial_name, row.testimonial_role].filter(Boolean).join(", ") || null;

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
const TOKEN = /^[A-Za-z0-9_-]{40,60}$/;

const profileName = (json: string) => { try { return String(JSON.parse(json).name || "A creator"); } catch { return "A creator"; } };
const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;

export async function listCreatorCollabs(db: D1Database, userId: string) {
  const rows = (await db.prepare("SELECT * FROM board_collabs WHERE user_id=? ORDER BY COALESCE(decided_at, created_at) DESC").bind(userId).all<Row>()).results;
  return rows.map(toCreator);
}

export const requestInputSchema = z.object({ note: z.string().trim().max(COLLAB_LIMITS.noteMax, `Keep the note under ${COLLAB_LIMITS.noteMax} characters`).default("") });

/**
 * Sends the brand a confirmation request for one of the creator's sent applications. One request per application,
 * ever; at most five open at once; never for a listing the creator posted or an address that is their own.
 */
export async function requestConfirmation(db: D1Database, user: { id: string; email: string }, applicationId: string, raw: unknown, options: { send: CollabMailer; origin: string; now?: number }) {
  const { note } = requestInputSchema.parse(raw);
  const now = options.now ?? Date.now();
  const application = await db.prepare(`SELECT a.id, a.job_id, a.recipient, a.job_title, a.company, a.profile_json, a.status, a.created_at, j.submitter_user_id
    FROM board_applications a LEFT JOIN board_jobs j ON j.id=a.job_id WHERE a.id=? AND a.user_id=?`).bind(applicationId, user.id)
    .first<{ id: string; job_id: string; recipient: string; job_title: string; company: string; profile_json: string; status: string; created_at: string; submitter_user_id: string | null }>();
  if (!application) throw new ApplicationError("Application not found", 404);
  if (application.status !== "sent") throw new ApplicationError("Only applications that were sent can be confirmed", 409);
  if (application.submitter_user_id === user.id || application.recipient.trim().toLowerCase() === user.email.trim().toLowerCase()) {
    throw new ApplicationError("This listing was posted from your account. Verified work has to be confirmed by someone else.", 409);
  }
  const existing = await db.prepare("SELECT status FROM board_collabs WHERE application_id=?").bind(applicationId).first<{ status: CollabStatus }>();
  if (existing) throw new ApplicationError("You’ve already asked about this application. Each application can be asked about once.", 409);
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM board_collabs WHERE user_id=? AND status='requested'").bind(user.id).first<{ n: number }>())?.n ?? 0;
  if (open >= COLLAB_LIMITS.maxOpen) throw new ApplicationError(`You have ${COLLAB_LIMITS.maxOpen} open requests. Wait for a brand to answer, or withdraw one, before asking another.`, 409);

  const token = newToken();
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO board_collabs (id, application_id, user_id, job_id, company, job_title, recipient, status, creator_note, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?)`)
    .bind(id, applicationId, user.id, application.job_id, application.company, application.job_title, application.recipient, note || null,
      await hashToken(token), now + COLLAB_LIMITS.expiryDays * DAY, now).run();
  try {
    await options.send(confirmationRequestEmail({
      to: application.recipient, creatorName: profileName(application.profile_json), company: application.company, jobTitle: application.job_title,
      appliedAt: application.created_at, note: note || null, url: confirmUrl(options.origin, token), days: COLLAB_LIMITS.expiryDays,
    }));
  } catch (error) {
    // Nothing was sent, so the creator can ask again.
    await db.prepare("DELETE FROM board_collabs WHERE id=?").bind(id).run();
    console.error("Confirmation request email failed", error);
    throw new ApplicationError("We couldn’t send the request. Please try again.", 503);
  }
  return toCreator((await db.prepare("SELECT * FROM board_collabs WHERE id=?").bind(id).first<Row>())!);
}

export const confirmUrl = (origin: string, token: string) => `${origin.replace(/\/$/, "")}/collabs/confirm/${token}`;

export async function withdrawRequest(db: D1Database, userId: string, id: string) {
  const result = await db.prepare("UPDATE board_collabs SET status='withdrawn', decided_at=? WHERE id=? AND user_id=? AND status='requested'").bind(Date.now(), id, userId).run();
  if (!result.meta.changes) throw new ApplicationError("This request can’t be withdrawn any more", 409);
}

export type TokenState = "open" | "expired" | "confirmed" | "declined" | "closed";
export interface TokenView {
  id: string; state: TokenState; creatorName: string; company: string; jobTitle: string; appliedAt: string; note: string | null;
  recipient: string; decidedAt: number | null; publicSlug: string | null;
}

/** What the brand's link shows. Null when the token is unknown. */
export async function collabForToken(db: D1Database, token: string, now = Date.now()): Promise<TokenView | null> {
  if (!TOKEN.test(token)) return null;
  const row = await db.prepare(`SELECT c.*, a.profile_json, a.created_at AS applied_at, p.public_slug, p.searchable FROM board_collabs c
    JOIN board_applications a ON a.id=c.application_id LEFT JOIN board_creator_profiles p ON p.user_id=c.user_id WHERE c.token_hash=?1 OR c.reminder_token_hash=?1`).bind(await hashToken(token))
    .first<Row & { profile_json: string; applied_at: string; public_slug: string | null; searchable: number | null }>();
  if (!row) return null;
  const state: TokenState = row.status === "requested" ? (row.expires_at <= now ? "expired" : "open")
    : row.status === "expired" ? "expired" : row.status === "confirmed" ? "confirmed" : row.status === "declined" ? "declined" : "closed";
  return {
    id: row.id, state, creatorName: profileName(row.profile_json), company: row.company, jobTitle: row.job_title, appliedAt: row.applied_at,
    note: row.creator_note, recipient: row.recipient, decidedAt: row.decided_at, publicSlug: row.searchable ? row.public_slug : null,
  };
}

const text = (max: number) => z.string().trim().max(max).transform(value => value || null);
export const decisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("confirm"),
    testimonial: text(COLLAB_LIMITS.testimonialMax).default(""),
    name: text(80).default(""),
    role: text(80).default(""),
    showCompany: z.boolean().default(true),
  }),
  z.object({ decision: z.literal("decline") }),
]);

/** Records the brand's answer once, and tells the creator. */
export async function decide(db: D1Database, token: string, raw: unknown, options: { send: CollabMailer; origin: string; now?: number }) {
  const now = options.now ?? Date.now();
  const input = decisionSchema.parse(raw);
  const view = await collabForToken(db, token, now);
  if (!view) throw new ApplicationError("This link isn’t valid", 404);
  if (view.state === "expired") throw new ApplicationError("This link has expired", 410);
  if (view.state !== "open") throw new ApplicationError("This request has already been answered", 409);
  const update = input.decision === "confirm"
    ? db.prepare(`UPDATE board_collabs SET status='confirmed', decided_at=?, testimonial=?, testimonial_name=?, testimonial_role=?, show_company=?
        WHERE id=? AND status='requested' AND expires_at>?`).bind(now, input.testimonial, input.testimonial ? input.name : null, input.testimonial ? input.role : null, input.showCompany ? 1 : 0, view.id, now)
    : db.prepare("UPDATE board_collabs SET status='declined', decided_at=? WHERE id=? AND status='requested' AND expires_at>?").bind(now, view.id, now);
  const result = await update.run();
  if (!result.meta.changes) throw new ApplicationError("This request has already been answered", 409);
  const row = (await db.prepare(`SELECT c.*, u.email AS creator_email, p.public_slug, p.share_id, p.searchable FROM board_collabs c JOIN users u ON u.id=c.user_id
    LEFT JOIN board_creator_profiles p ON p.user_id=c.user_id WHERE c.id=?`).bind(view.id)
    .first<Row & { creator_email: string; public_slug: string | null; share_id: string | null; searchable: number | null }>())!;
  const origin = options.origin.replace(/\/$/, "");
  const mail = input.decision === "confirm"
    ? confirmedEmail({ to: row.creator_email, creatorFirst: firstOf(view.creatorName), company: row.company, jobTitle: row.job_title, testimonial: row.testimonial, byline: byline(row),
      profileUrl: row.searchable && row.public_slug ? `${origin}/ugc-creators/${row.public_slug}` : `${origin}/dashboard/verified` })
    : declinedEmail({ to: row.creator_email, company: row.company, jobTitle: row.job_title });
  await options.send(mail).catch(error => console.error("Collab decision email failed", error));
  return { status: row.status, publicSlug: row.searchable ? row.public_slug : null };
}

export const creatorCollabUpdateSchema = z.object({ shown: z.boolean().optional(), portfolioItemId: z.string().max(64).nullable().optional() });

/** The creator can hide a confirmed job and link one of their portfolio videos to it. They can't edit what the brand wrote. */
export async function updateCreatorCollab(db: D1Database, userId: string, id: string, raw: unknown) {
  const input = creatorCollabUpdateSchema.parse(raw);
  const row = await db.prepare("SELECT * FROM board_collabs WHERE id=? AND user_id=? AND status='confirmed'").bind(id, userId).first<Row>();
  if (!row) throw new ApplicationError("Verified job not found", 404);
  if (input.portfolioItemId) {
    const item = await db.prepare("SELECT 1 AS found FROM creator_portfolio_items WHERE id=? AND user_id=?").bind(input.portfolioItemId, userId).first();
    if (!item) throw new ApplicationError("Video not found", 404);
  }
  await db.prepare("UPDATE board_collabs SET hidden_by_creator=?, portfolio_item_id=? WHERE id=?")
    .bind(input.shown === undefined ? row.hidden_by_creator : (input.shown ? 0 : 1), input.portfolioItemId === undefined ? row.portfolio_item_id : input.portfolioItemId, id).run();
  return toCreator((await db.prepare("SELECT * FROM board_collabs WHERE id=?").bind(id).first<Row>())!);
}

/** Confirmed jobs the creator shows on their profile, newest first. */
export async function publicCollabs(db: D1Database, userId: string): Promise<PublicCollab[]> {
  const rows = (await db.prepare("SELECT * FROM board_collabs WHERE user_id=? AND status='confirmed' AND hidden_by_creator=0 ORDER BY decided_at DESC").bind(userId).all<Row>()).results;
  return rows.map(row => ({
    id: row.id, company: row.show_company ? row.company : "A brand", companyHidden: !row.show_company, jobTitle: row.job_title,
    decidedAt: row.decided_at ?? row.created_at, testimonial: row.testimonial, byline: byline(row),
  }));
}

export async function verifiedCounts(db: D1Database, userIds: string[]) {
  const counts = new Map<string, number>();
  for (let start = 0; start < userIds.length; start += 90) {
    const chunk = userIds.slice(start, start + 90);
    if (!chunk.length) continue;
    const rows = (await db.prepare(`SELECT user_id, COUNT(*) AS n FROM board_collabs WHERE status='confirmed' AND hidden_by_creator=0 AND user_id IN (${chunk.map(() => "?").join(",")}) GROUP BY user_id`)
      .bind(...chunk).all<{ user_id: string; n: number }>()).results;
    for (const row of rows) counts.set(row.user_id, row.n);
  }
  return counts;
}

/**
 * The 10-minute cron: one reminder on day 7 to brands that haven't answered, and open requests past 14 days marked
 * expired. The reminder has its own link (only token hashes are stored); the first email's link keeps working.
 */
export async function sweepCollabs(db: D1Database, options: { send: CollabMailer; origin: string; now?: number; limit?: number }) {
  const now = options.now ?? Date.now();
  const expired = await db.prepare("UPDATE board_collabs SET status='expired' WHERE status='requested' AND expires_at<=?").bind(now).run();
  const due = (await db.prepare(`SELECT c.*, a.profile_json FROM board_collabs c JOIN board_applications a ON a.id=c.application_id
    WHERE c.status='requested' AND c.reminded_at IS NULL AND c.created_at<=? AND c.expires_at>? ORDER BY c.created_at LIMIT ?`)
    .bind(now - COLLAB_LIMITS.reminderDays * DAY, now, options.limit ?? 20).all<Row & { profile_json: string }>()).results;
  let reminded = 0;
  for (const row of due) {
    const token = newToken();
    const claimed = await db.prepare("UPDATE board_collabs SET reminded_at=?, reminder_token_hash=? WHERE id=? AND reminded_at IS NULL AND status='requested'").bind(now, await hashToken(token), row.id).run();
    if (!claimed.meta.changes) continue;
    try {
      await options.send(confirmationReminderEmail({ to: row.recipient, creatorName: profileName(row.profile_json), jobTitle: row.job_title, url: confirmUrl(options.origin, token) }));
      reminded += 1;
    } catch (error) {
      // Try again on the next run.
      await db.prepare("UPDATE board_collabs SET reminded_at=NULL, reminder_token_hash=NULL WHERE id=?").bind(row.id).run();
      console.error("Collab reminder failed", error);
    }
  }
  return { expired: expired.meta.changes ?? 0, reminded };
}

/** Admin actions. */
export async function revokeCollab(db: D1Database, id: string, note: string, now = Date.now()) {
  const result = await db.prepare("UPDATE board_collabs SET status='revoked', revoked_note=?, decided_at=COALESCE(decided_at, ?) WHERE id=? AND status IN ('confirmed', 'requested')").bind(note, now, id).run();
  if (!result.meta.changes) throw new ApplicationError("Nothing to revoke", 409);
}
export async function removeTestimonial(db: D1Database, id: string) {
  await db.prepare("UPDATE board_collabs SET testimonial=NULL, testimonial_name=NULL, testimonial_role=NULL WHERE id=?").bind(id).run();
}
export async function collabOwner(db: D1Database, id: string) {
  return db.prepare("SELECT c.user_id, c.company, c.job_title, c.status, u.email FROM board_collabs c JOIN users u ON u.id=c.user_id WHERE c.id=?").bind(id)
    .first<{ user_id: string; company: string; job_title: string; status: CollabStatus; email: string }>();
}
