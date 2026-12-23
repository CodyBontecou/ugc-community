import type { D1Database } from "@/cloudflare-env";
import { labelApplication } from "./applicant-inbox";
import { EMAIL_STATUSES, type EmailStatus } from "./applicant-inbox-terms";
import { readProfile } from "./profile-read";

/**
 * The Shortlist / Not a fit / Hired buttons in the application email (docs/job-board.md, "Applicant inbox"): a brand
 * that works from email labels an applicant without signing in. The signed token in the link is the permission.
 * - Opening a link changes nothing: mail scanners open links. The page's button posts to /api/job-board/applicant-status.
 * - The brand's reply to the creator can quote the email, links included. So the page never shows the label already
 *   saved (a creator must not learn they were marked Not a fit), and a token only reaches its own application.
 */
const SITE = "https://ugc.community";
const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function signature(secret: string, applicationId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(`applicant-status:${applicationId}`))).slice(0, 32);
}
export async function applicantStatusToken(secret: string, applicationId: string) {
  if (!secret) throw new Error("Applicant status links need a signing secret");
  return `${applicationId}.${await signature(secret, applicationId)}`;
}
export async function verifyApplicantStatusToken(secret: string, token: string | null | undefined) {
  if (!secret || !token || token.length > 200) return null;
  const dot = token.lastIndexOf(".");
  const applicationId = token.slice(0, dot), sig = token.slice(dot + 1);
  if (dot < 1 || !/^[a-zA-Z0-9-]{1,100}$/.test(applicationId)) return null;
  const expected = await signature(secret, applicationId);
  let diff = expected.length ^ sig.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
  return diff === 0 ? applicationId : null;
}

export type StatusLinks = Record<EmailStatus, string>;
/** One link per button. Null without a signing secret: the email then goes out without buttons rather than failing. */
export async function applicantStatusLinks(secret: string | undefined, applicationId: string): Promise<StatusLinks | null> {
  if (!secret) return null;
  const token = encodeURIComponent(await applicantStatusToken(secret, applicationId));
  return Object.fromEntries(EMAIL_STATUSES.map(status => [status, `${SITE}/applicant-status?token=${token}&status=${status}`])) as StatusLinks;
}

/** What the link's page shows. Leaves out the current label on purpose (see the top of this file). */
export async function applicantForToken(db: D1Database, secret: string, token: string | null | undefined) {
  const id = await verifyApplicantStatusToken(secret, token);
  if (!id) return null;
  const row = await db.prepare("SELECT job_id AS jobId, job_title AS jobTitle, company, profile_json AS profile FROM board_applications WHERE id=? AND status='sent'")
    .bind(id).first<{ jobId: string; jobTitle: string; company: string; profile: string }>();
  return row ? { jobId: row.jobId, jobTitle: row.jobTitle, company: row.company, name: readProfile(row.profile)?.name || "This creator" } : null;
}

/** Saves a button press. Null for a link we didn't sign, or an application that never reached the brand. */
export async function labelFromEmail(db: D1Database, secret: string, token: string, status: EmailStatus, now = new Date()) {
  const id = await verifyApplicantStatusToken(secret, token);
  if (!id) return null;
  const row = await db.prepare("SELECT job_id AS jobId FROM board_applications WHERE id=? AND status='sent'").bind(id).first<{ jobId: string }>();
  if (!row) return null;
  await labelApplication(db, { id, jobId: row.jobId }, status, "email", now);
  return { jobId: row.jobId, status };
}
