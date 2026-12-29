import type { D1Database } from "@/cloudflare-env";

export type ApplicationHistoryEntry = {
  id: string;
  job_id: string;
  job_title: string;
  company: string;
  status: string;
  failure_retryable: number;
  created_at: string;
  /** When the brand opened it on ugc.community. Null doesn't mean unread: brands also get every application by email. */
  seen_at?: string | null;
  /** From the listing, when it still exists. */
  compensation_text?: string | null;
  compensation_type?: string | null;
};

export async function listCreatorApplications(db: D1Database, userId: string) {
  const result = await db.prepare(`SELECT a.id, a.job_id, a.job_title, a.company, a.status, a.failure_retryable, a.created_at, a.seen_at,
      j.compensation_text, j.compensation_type
    FROM board_applications a LEFT JOIN board_jobs j ON j.id=a.job_id WHERE a.user_id=? ORDER BY a.created_at DESC LIMIT 50`)
    .bind(userId).all<ApplicationHistoryEntry>();
  if (!result.success) throw new Error("Could not load application history");
  return result.results;
}

export function applicationStatusLabel(application: Pick<ApplicationHistoryEntry, "status" | "failure_retryable">) {
  if (application.status === "sent") return "Sent";
  if (application.status === "failed" && application.failure_retryable) return "Email rejected, open to retry";
  return "Send status needs checking";
}
