import { z } from "zod";
import type { D1Database } from "@/cloudflare-env";
import { ApplicationError } from "./applications";
import { JOB_REPORT_REASONS, type JobReportReason } from "./job-report-reasons";
import { VISIBLE, visibleBindings } from "./search";
export { JOB_REPORT_REASONS, type JobReportReason } from "./job-report-reasons";

// Reports on job listings. Anyone can report a live listing, counted once per reporter (a signed-in account, or a
// salted hash of the IP address). Admins hear about the first report. Reports from AUTO_PAUSE_REPORTS different
// people send a listing back to review, off the board, until an admin publishes it again or closes it.

export const AUTO_PAUSE_REPORTS = 3;
export const jobReportSchema = z.object({
  jobId: z.string().trim().regex(/^[a-zA-Z0-9-]{1,100}$/),
  reason: z.enum(Object.keys(JOB_REPORT_REASONS) as [JobReportReason, ...JobReportReason[]], "Choose a reason"),
  details: z.string().trim().max(500).default(""),
});

export interface JobReportResult { openReports: number; firstReport: boolean; paused: boolean; job: { title: string; company: string } }

export async function reportJob(db: D1Database, report: { jobId: string; reporterKey: string; reporterUserId: string | null; reason: JobReportReason; details: string }, now = new Date().toISOString()): Promise<JobReportResult> {
  const job = await db.prepare(`SELECT id, title, company, submitter_user_id FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(report.jobId, ...visibleBindings(now))
    .first<{ id: string; title: string; company: string; submitter_user_id: string | null }>();
  if (!job) throw new ApplicationError("This listing isn’t on the board any more", 404);
  if (report.reporterUserId && report.reporterUserId === job.submitter_user_id) throw new ApplicationError("You can’t report your own listing", 400);
  await db.prepare(`INSERT OR IGNORE INTO board_job_reports (id, job_id, reporter_key, reporter_user_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), job.id, report.reporterKey, report.reporterUserId, report.reason, report.details.slice(0, 500), now).run();
  const open = (await db.prepare("SELECT COUNT(*) AS n FROM board_job_reports WHERE job_id=? AND resolved_at IS NULL").bind(job.id).first<{ n: number }>())?.n ?? 0;
  let paused = false;
  if (open >= AUTO_PAUSE_REPORTS) {
    const note = `Sent back to review automatically after reports from ${open} people (${now.slice(0, 10)}).`;
    const result = await db.prepare(`UPDATE board_jobs SET status='pending_review', review_notes=trim(review_notes || char(10) || ?), updated_at=? WHERE id=? AND status='published'`)
      .bind(note, now, job.id).run();
    paused = Boolean(result.meta.changes);
  }
  return { openReports: open, firstReport: open === 1, paused, job: { title: job.title, company: job.company } };
}

export interface OpenJobReport { job_id: string; reason: JobReportReason; details: string; created_at: string }
/** Open reports for the listings on one admin queue page, grouped by listing. */
export async function openJobReports(db: D1Database, jobIds: string[]) {
  const byJob = new Map<string, OpenJobReport[]>();
  if (!jobIds.length) return byJob;
  const rows = await db.prepare(`SELECT job_id, reason, details, created_at FROM board_job_reports WHERE resolved_at IS NULL AND job_id IN (${jobIds.map(() => "?").join(",")}) ORDER BY created_at`)
    .bind(...jobIds).all<OpenJobReport>();
  for (const row of rows.results) byJob.set(row.job_id, [...(byJob.get(row.job_id) || []), row]);
  return byJob;
}

/** Closes a listing's open reports: dismissed (nothing wrong) or actioned (the listing was fixed, rejected or closed). */
export async function resolveJobReports(db: D1Database, jobId: string, resolution: "dismissed" | "actioned", now = new Date().toISOString()) {
  await db.prepare("UPDATE board_job_reports SET resolved_at=?, resolution=? WHERE job_id=? AND resolved_at IS NULL").bind(now, resolution, jobId).run();
}
