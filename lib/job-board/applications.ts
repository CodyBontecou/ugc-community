import * as z from "zod";
import { EmailDeliveryError } from "@/lib/email/delivery";
import { isSuppressed, ownerEmail } from "./brand-email";
import type { D1Database } from "@/cloudflare-env";
import { VISIBLE, visibleBindings } from "./search";
import { creatorProfileSchema, getCreatorProfile, saveCreatorProfile, type CreatorProfile } from "./profiles";
import { DAILY_APPLICATION_LIMIT } from "./apply-state";
export const applicationSchema = z.object({
  message: z.string().trim().min(20, "Add a short message explaining your fit (at least 20 characters)").max(3000),
  consent: z.literal(true, { error: "Confirm that you want to share your profile and email with this employer" }),
});
export interface Application {
  id: string; job_id: string; user_id: string; recipient: string; reply_email: string;
  job_title: string; company: string; profile_json: string; message: string;
  status: "pending" | "sending" | "sent" | "failed"; created_at: string; lease_until: string | null; provider_id: string | null; failure_retryable: number;
  /** Set while sending to the owner's account email instead: the listed address that isn't accepting mail. */
  undeliverable?: string;
}
export class ApplicationError extends Error {
  constructor(message: string, public status = 400, public retryable = false) { super(message); }
}
export type ApplicationSender = (application: Application, profile: CreatorProfile) => Promise<string>;
/**
 * A creator with no profile yet fills one in on the apply page and sends it with the application (`profile` in the
 * body), so applying is one step. Saved only when they have no profile (an existing one is never overwritten from
 * here) and only after the message and consent pass. It starts unlisted. True when it saved one.
 */
export async function saveStarterProfile(db: D1Database, user: { id: string; emailVerified: boolean }, raw: unknown) {
  const sent = (raw && typeof raw === "object" ? (raw as { profile?: unknown }).profile : undefined);
  if (sent === undefined || sent === null) return false;
  if (!user.emailVerified) throw new ApplicationError("Verify your email before applying", 403);
  applicationSchema.parse(raw);
  const profile = creatorProfileSchema.parse(sent);
  if (await getCreatorProfile(db, user.id)) return false;
  // Rates are set on the portfolio page; the directory listing is a separate opt-in after applying.
  await saveCreatorProfile(db, user.id, { ...profile, rates: undefined, ratesVisibility: undefined });
  return true;
}

export async function submitApplication(db: D1Database, user: { id: string; email: string; emailVerified: boolean }, jobId: string, raw: unknown, send: ApplicationSender) {
  if (!user.emailVerified) throw new ApplicationError("Verify your email before applying", 403);
  const input = applicationSchema.parse(raw);
  const now = new Date().toISOString();
  const job = await db.prepare(`SELECT id, title, company, application_email FROM board_jobs WHERE id=? AND ${VISIBLE}`)
    .bind(jobId, ...visibleBindings(now)).first<{ id: string; title: string; company: string; application_email: string | null }>();
  if (!job?.application_email) throw new ApplicationError("This job does not accept email applications or is no longer open", 409);
  const saved = await getCreatorProfile(db, user.id);
  if (!saved) throw new ApplicationError("Save your creator profile before applying");
  // One immutable snapshot per applicant and job. Retries reuse the original payload.
  await db.prepare(`INSERT OR IGNORE INTO board_applications
    (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?
    WHERE (SELECT COUNT(*) FROM board_applications WHERE user_id=? AND created_at>=?) < ${DAILY_APPLICATION_LIMIT}`)
    .bind(crypto.randomUUID(), jobId, user.id, job.application_email, user.email, job.title, job.company,
      JSON.stringify(saved.profile), input.message, now, user.id, new Date(Date.now() - 86400_000).toISOString()).run();
  const application = await db.prepare("SELECT * FROM board_applications WHERE job_id=? AND user_id=?").bind(jobId, user.id).first<Application>();
  if (!application) throw new ApplicationError(`You have reached the daily limit of ${DAILY_APPLICATION_LIMIT} applications`, 429);
  if (application.status === "sent") return application;
  // Never sent, or definitely refused: safe to send to the address the listing has now.
  const unsent = application.status === "pending" || (application.status === "failed" && Boolean(application.failure_retryable));
  if (!unsent && application.recipient !== job.application_email) throw new ApplicationError("The application destination changed. Please contact support before retrying.", 409);
  if (application.status === "sending") {
    if (application.lease_until && application.lease_until > now) throw new ApplicationError("Your application is being sent. Check again in a moment.", 409);
    throw new ApplicationError("This application's send status needs checking. Please contact support before retrying.", 409);
  }
  if (application.status === "failed" && !application.failure_retryable) {
    throw new ApplicationError("This application's send status needs checking. Please contact support before retrying.", 409);
  }
  const lease = new Date(Date.now() + 120_000).toISOString();
  const claimed = await db.prepare(`UPDATE board_applications SET status='sending', recipient=?, failure_retryable=0, lease_until=?
    WHERE id=? AND (status='pending' OR (status='failed' AND failure_retryable=1))`)
    .bind(job.application_email, lease, application.id).run();
  if (!claimed.meta.changes) throw new ApplicationError("Your application is being sent. Check again in a moment.", 409);
  application.recipient = job.application_email;
  const profile = JSON.parse(application.profile_json) as CreatorProfile;
  let providerId: string;
  try {
    try { providerId = await send(application, profile); }
    catch (error) {
      const owner = isSuppressed(error) ? await ownerEmail(db, jobId, application.recipient) : null;
      if (!owner) throw error;
      providerId = await send({ ...application, recipient: owner, undeliverable: application.recipient }, profile);
      application.recipient = owner;
    }
  } catch (error) {
    const retryable = error instanceof EmailDeliveryError && error.retryable;
    await db.prepare("UPDATE board_applications SET status=?, failure_retryable=?, lease_until=NULL WHERE id=? AND lease_until=?")
      .bind(retryable ? "failed" : "sending", retryable ? 1 : 0, application.id, lease).run();
    // Sending again can't work until the brand changes its address, so don't offer it.
    if (isSuppressed(error)) throw new ApplicationError("This brand’s email address isn’t accepting mail, so your application wasn’t sent. We saved it, and you can send it once they fix their address.", 409);
    throw new ApplicationError(retryable ? "Email was not accepted. You can retry your saved application." : "Sending could not be confirmed. Contact support before retrying to avoid a duplicate application.", 503, retryable);
  }
  await db.prepare("UPDATE board_applications SET status='sent', recipient=?, provider_id=?, lease_until=NULL WHERE id=? AND lease_until=?")
    .bind(application.recipient, providerId, application.id, lease).run();
  return { ...application, status: "sent" as const, provider_id: providerId };
}
