import * as z from "zod";
import type { D1Database } from "@/cloudflare-env";
import { VISIBLE, visibleBindings } from "./search";
import { ApplicationError, applicationSchema, submitApplication, type Application, type ApplicationSender } from "./applications";
import { creatorProfileSchema, getCreatorProfile, saveCreatorProfile, type CreatorProfile } from "./profiles";

/**
 * "Write first, confirm last" (docs/job-board.md, Quick apply): a signed-out creator writes a quick-apply application,
 * we keep it as a draft and email one confirm link. Following it signs them in (creating the account) and sends the
 * application through submitApplication, with its daily limit and one-per-job rule. Nothing reaches the brand before.
 */
export const DRAFT_DAYS = 7;
export const DRAFT_LIMITS = {
  /** New drafts per address and per client IP in 24 hours. */
  perEmail: 5, perIp: 10,
  /** Confirm emails for one draft (each rewrite sends a fresh link), and the wait between them. */
  sendsPerDraft: 3, resendCooldownMs: 60_000,
} as const;

export const draftSchema = applicationSchema.extend({
  jobId: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter the email address brands should reply to").max(254)),
  profile: creatorProfileSchema,
  /** Ticked "Email me new jobs every Monday": subscribed to the jobs list once the application is sent. */
  jobsEmail: z.boolean().optional(),
  /** Honeypot: a field people never see. Anything in it means a bot. */
  website: z.string().max(0, "Could not save your application").optional(),
});

export interface DraftRow {
  id: string; job_id: string; email: string; profile_json: string; message: string; token_hash: string; ip_hash: string | null;
  sends: number; created_at: string; last_sent_at: string; expires_at: string; claimed_at: string | null; confirmed_at: string | null; application_id: string | null;
  jobs_email: number;
}

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
export async function sha256(text: string) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))); }
/** 32 random bytes, URL-safe. Only its hash is stored. */
export function newDraftToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export const ipHash = (ip: string | null, secret: string) => ip ? sha256(`${ip}|${secret}`) : Promise.resolve(null);

/** Drafts past their 7 days, confirmed or not. Run by the 10-minute cron and before each new draft. */
export async function deleteExpiredDrafts(db: D1Database, now = new Date()) {
  const result = await db.prepare("DELETE FROM board_application_drafts WHERE expires_at<=?").bind(now.toISOString()).run();
  return result.meta.changes ?? 0;
}

/** Daily totals that outlive the drafts (board_application_draft_days). */
async function countDraft(db: D1Database, at: string, column: "saved" | "confirmed") {
  await db.prepare(`INSERT INTO board_application_draft_days (day, ${column}) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET ${column}=${column}+1`).bind(at.slice(0, 10)).run();
}

type OpenJob = { id: string; title: string; company: string };
async function openEmailJob(db: D1Database, jobId: string, now: string) {
  return db.prepare(`SELECT id, title, company FROM board_jobs WHERE id=? AND application_email IS NOT NULL AND application_email<>'' AND ${VISIBLE}`)
    .bind(jobId, ...visibleBindings(now)).first<OpenJob>();
}

/**
 * Saves (or rewrites) the draft for this address and job and returns the token for its confirm link. One draft per
 * address and job; rewriting replaces the content, sends a new link and invalidates the old one.
 */
export async function saveApplicationDraft(db: D1Database, raw: unknown, options: { ipHash: string | null; now?: Date }) {
  const input = draftSchema.parse(raw);
  const now = options.now ?? new Date(), at = now.toISOString(), dayAgo = new Date(now.getTime() - 86400_000).toISOString();
  const email = input.email.trim().toLowerCase();
  const job = await openEmailJob(db, input.jobId, at);
  if (!job) throw new ApplicationError("This job does not accept email applications or is no longer open", 409);
  await deleteExpiredDrafts(db, now);
  const existing = await db.prepare("SELECT * FROM board_application_drafts WHERE job_id=? AND email=?").bind(job.id, email).first<DraftRow>();
  if (existing?.confirmed_at) throw new ApplicationError("You already applied to this job. Sign in to see it.", 409);
  if (existing) {
    if (existing.sends >= DRAFT_LIMITS.sendsPerDraft) throw new ApplicationError("We’ve already sent the confirm link a few times. Check your inbox and spam folder for it.", 429);
    if (Date.parse(existing.last_sent_at) > now.getTime() - DRAFT_LIMITS.resendCooldownMs) throw new ApplicationError("We just sent you a confirm link. Wait a minute before asking for another.", 429);
  } else {
    const [byEmail, byIp] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS n FROM board_application_drafts WHERE email=? AND created_at>?").bind(email, dayAgo).first<{ n: number }>(),
      options.ipHash ? db.prepare("SELECT COUNT(*) AS n FROM board_application_drafts WHERE ip_hash=? AND created_at>?").bind(options.ipHash, dayAgo).first<{ n: number }>() : null,
    ]);
    if ((byEmail?.n ?? 0) >= DRAFT_LIMITS.perEmail || (byIp?.n ?? 0) >= DRAFT_LIMITS.perIp) throw new ApplicationError("Too many applications waiting for confirmation. Confirm the ones in your inbox, or try again tomorrow.", 429);
  }
  const token = newDraftToken(), tokenHash = await sha256(token);
  const expires = new Date(now.getTime() + DRAFT_DAYS * 86400_000).toISOString();
  // Rates are set on the portfolio page, as for a signed-in first application (saveStarterProfile).
  const profile = JSON.stringify({ ...input.profile, rates: undefined, ratesVisibility: undefined });
  const id = existing?.id ?? crypto.randomUUID();
  if (existing) {
    await db.prepare(`UPDATE board_application_drafts SET profile_json=?, message=?, token_hash=?, ip_hash=?, sends=sends+1, last_sent_at=?, expires_at=?, claimed_at=NULL, jobs_email=?
      WHERE id=? AND confirmed_at IS NULL`).bind(profile, input.message, tokenHash, options.ipHash, at, expires, input.jobsEmail ? 1 : 0, id).run();
  } else {
    await db.prepare(`INSERT INTO board_application_drafts (id, job_id, email, profile_json, message, token_hash, ip_hash, sends, created_at, last_sent_at, expires_at, jobs_email)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`).bind(id, job.id, email, profile, input.message, tokenHash, options.ipHash, at, at, expires, input.jobsEmail ? 1 : 0).run();
  }
  await countDraft(db, at, "saved");
  return { id, token, email, job, profile: JSON.parse(profile) as CreatorProfile };
}

export type DraftLookup =
  | { kind: "ready" | "used" | "sent"; draft: DraftRow; job: { title: string; company: string; open: boolean } }
  | { kind: "missing" };

/** What the confirm page shows for a token: the draft to send, or why it can't be. */
export async function draftByToken(db: D1Database, token: string, now = new Date()): Promise<DraftLookup> {
  if (!token || token.length > 200) return { kind: "missing" };
  const draft = await db.prepare("SELECT * FROM board_application_drafts WHERE token_hash=? AND expires_at>?").bind(await sha256(token), now.toISOString()).first<DraftRow>();
  if (!draft) return { kind: "missing" };
  const row = await db.prepare("SELECT title, company FROM board_jobs WHERE id=?").bind(draft.job_id).first<{ title: string; company: string }>();
  const open = Boolean(await openEmailJob(db, draft.job_id, now.toISOString()));
  const job = { title: row?.title ?? "", company: row?.company ?? "", open };
  return { kind: draft.confirmed_at ? "sent" : draft.claimed_at ? "used" : "ready", draft, job };
}

/**
 * Uses the confirm link, once: marks the draft claimed and returns who to sign in. Null when the token is unknown,
 * expired or already used. The sign-in it leads to is what proves the address.
 */
export async function claimDraft(db: D1Database, token: string, now = new Date()) {
  if (!token || token.length > 200) return null;
  const at = now.toISOString();
  const row = await db.prepare(`UPDATE board_application_drafts SET claimed_at=? WHERE token_hash=? AND claimed_at IS NULL AND confirmed_at IS NULL AND expires_at>?
    RETURNING id, job_id, email, profile_json`).bind(at, await sha256(token), at).first<{ id: string; job_id: string; email: string; profile_json: string }>();
  if (!row) return null;
  const name = (JSON.parse(row.profile_json) as Partial<CreatorProfile>).name ?? "";
  return { id: row.id, jobId: row.job_id, email: row.email, name };
}

/**
 * After the confirm link signed the creator in: save their starter profile if they have none (never overwriting one),
 * then send through submitApplication. Only the signed-in owner of a claimed draft can send it. A listing that closed
 * meanwhile throws 409 before anything is saved or sent.
 */
export async function completeDraft(db: D1Database, user: { id: string; email: string; emailVerified: boolean }, draftId: string, send: ApplicationSender, now = new Date()) {
  const draft = await db.prepare("SELECT * FROM board_application_drafts WHERE id=?").bind(draftId).first<DraftRow>();
  if (!draft || !draft.claimed_at || draft.email !== user.email.trim().toLowerCase()) throw new ApplicationError("This application link isn’t yours or has expired", 403);
  if (draft.application_id) {
    const sent = await db.prepare("SELECT * FROM board_applications WHERE id=?").bind(draft.application_id).first<Application>();
    if (sent) return { draft, application: sent, savedProfile: false };
  }
  if (!await openEmailJob(db, draft.job_id, now.toISOString())) throw new ApplicationError("This job does not accept email applications or is no longer open", 409);
  if (!user.emailVerified) throw new ApplicationError("Verify your email before applying", 403);
  let savedProfile = false;
  if (!await getCreatorProfile(db, user.id)) {
    await saveCreatorProfile(db, user.id, creatorProfileSchema.parse(JSON.parse(draft.profile_json)));
    savedProfile = true;
  }
  const mark = async () => {
    const row = await db.prepare("SELECT id, status FROM board_applications WHERE job_id=? AND user_id=?").bind(draft.job_id, user.id).first<{ id: string; status: string }>();
    if (!row) return;
    const marked = await db.prepare("UPDATE board_application_drafts SET application_id=?, confirmed_at=? WHERE id=? AND confirmed_at IS NULL").bind(row.id, now.toISOString(), draft.id).run();
    if (!marked.meta.changes) return;
    await db.prepare("UPDATE board_applications SET via_draft=1 WHERE id=?").bind(row.id).run();
    await countDraft(db, now.toISOString(), "confirmed");
  };
  try {
    const application = await submitApplication(db, user, draft.job_id, { message: draft.message, consent: true }, send);
    await mark();
    return { draft, application, savedProfile };
  } catch (error) {
    // A saved but unsent application (email refused, limit) is the apply page's to show from here.
    await mark();
    throw error;
  }
}

/** The one email a draft sends: a link that confirms and sends it. */
export function draftConfirmEmail(input: { company: string; title: string; url: string; message: string; origin: string }) {
  const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
  const subject = `Confirm to send your application to ${input.company}`.replace(/[\r\n]/g, " ").slice(0, 200);
  const preview = input.message.length > 280 ? `${input.message.slice(0, 279).trimEnd()}…` : input.message;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1A1614">
<p style="margin:0 0 24px;font-size:16px;font-weight:600"><img src="${input.origin}/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>
<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3">One click to send your application</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#453D37">You wrote an application for <strong>${escape(input.title)}</strong> at ${escape(input.company)}. It goes to them only after you confirm this is your email.</p>
<p style="margin:0 0 20px;padding:12px 16px;border-left:3px solid #E7DDD7;font-size:14px;line-height:1.6;color:#625850;white-space:pre-wrap">${escape(preview)}</p>
<p style="margin:0 0 20px"><a href="${escape(input.url)}" style="display:inline-block;padding:13px 22px;background:#1A1614;color:#FFFFFF;border-radius:8px;font-weight:600;text-decoration:none">Confirm and send</a></p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#625850">The link works for ${DRAFT_DAYS} days and signs you in to ugc.community, where your application history lives. If you didn’t write this, ignore this email: nothing is sent.</p>
</div>`;
  const text = `One click to send your application\n\nYou wrote an application for ${input.title} at ${input.company}. It goes to them only after you confirm this is your email:\n\n${input.url}\n\n"${preview}"\n\nThe link works for ${DRAFT_DAYS} days and signs you in to ugc.community. If you didn't write this, ignore this email: nothing is sent.`;
  return { subject, html, text };
}
