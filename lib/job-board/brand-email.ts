import type { D1Database } from "@/cloudflare-env";
import { EmailDeliveryError } from "../email/delivery";

// A brand can list an address that doesn't exist. Its first email bounces, then Cloudflare suppresses the address and
// refuses every later send, for good. The person who posted the listing has a verified account email, and can already
// see its applicants in the inbox, so email the listed address can't take goes there instead, with a note saying why.

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
export const isSuppressed = (error: unknown) => error instanceof EmailDeliveryError && error.code === "E_RECIPIENT_SUPPRESSED";

/** The verified account email of the listing's owner, or null when there is none or it is the address that failed. */
export async function ownerEmail(db: D1Database, jobId: string, failed: string) {
  const row = await db.prepare(`SELECT u.email FROM board_jobs j JOIN users u ON u.id=j.submitter_user_id
    WHERE j.id=? AND u.email_verified=1 AND u.status='active'`).bind(jobId).first<{ email: string }>();
  if (!row || /placeholder\.invalid$/i.test(row.email) || row.email.trim().toLowerCase() === failed.trim().toLowerCase()) return null;
  return row.email;
}

/** Puts "you're getting this here because…" above an email that couldn't go to the listing's own address. */
export function withFallbackNote<T extends { html: string; text: string }>(content: T, input: { failed: string; origin?: string }): T {
  const postingsUrl = `${(input.origin || "https://ugc.community").replace(/\/$/, "")}/dashboard/postings`;
  const why = `We sent this to your account email because ${input.failed} isn't accepting mail.`;
  return {
    ...content,
    text: `${why} Update your listing's email address: ${postingsUrl}\n\n${content.text}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:16px 24px 0;color:#1A1614"><p style="margin:0;padding:12px 16px;border:1px solid #D9D2CD;border-radius:8px;font-size:14px;line-height:1.6">${escape(why)} <a href="${escape(postingsUrl)}" style="color:#1A1614;font-weight:600">Update your listing’s email address</a></p></div>${content.html}`,
  };
}

interface BrandMessage { to: string; html: string; text: string; headers: Record<string, string> }

/**
 * Wraps the sender the brand email sweeps use. Messages name their listing in X-Listing-ID. When nobody can be reached
 * this returns null instead of throwing: the sweeps release a failed row for the next run, which would try a dead
 * address every ten minutes. The row stays claimed, so it counts as sent there; the log line is the record.
 */
export function brandSender<M extends BrandMessage>(db: D1Database, send: (message: M) => Promise<string>, origin?: string) {
  return async (message: M): Promise<string | null> => {
    try { return await send(message); }
    catch (error) {
      if (!isSuppressed(error)) throw error;
      const jobId = message.headers["X-Listing-ID"];
      const to = jobId ? await ownerEmail(db, jobId, message.to) : null;
      // Emails with an unsubscribe link also respect an opt-out made with the account email.
      const optedOut = to && message.headers["List-Unsubscribe"]
        && await db.prepare("SELECT 1 FROM board_results_email_optouts WHERE email=?").bind(to.toLowerCase()).first();
      if (to && !optedOut) {
        try { return await send({ ...withFallbackNote(message, { failed: message.to, origin }), to }); }
        catch (fallbackError) { if (!isSuppressed(fallbackError)) throw fallbackError; }
      }
      console.error("Brand email undeliverable", { jobId });
      return null;
    }
  };
}
