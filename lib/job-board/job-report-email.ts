import { emailBrandMark } from "@/lib/email/brand";
import { sendEmail } from "@/lib/email/transport";
import { JOB_REPORT_REASONS, type JobReportReason } from "./job-report-reasons";

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);

/** Tells admins (ADMIN_EMAILS) about a listing's first open report, when reports sent it back to review, and when a paid listing reached that many reports but stayed live. */
export async function notifyAdminsOfJobReport(input: { title: string; company: string; reason: JobReportReason; details: string; paused: boolean; paidKeptLive?: boolean; openReports: number }) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map(email => email.trim()).filter(Boolean);
  if (!admins.length) return;
  const queue = `${(process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "")}/dashboard/admin/opportunities`;
  const listing = `${input.title} at ${input.company}`;
  const headline = input.paused ? `Listing sent back to review after ${input.openReports} reports: ${listing}`
    // Paid listings aren't pulled automatically, so an admin has to look.
    : input.paidKeptLive ? `Paid listing reported by ${input.openReports} people, still live: ${listing}`
    : `Listing reported: ${listing}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<h1 style="font-size:20px">${escape(headline)}</h1>`
    + `<p><strong>Reason:</strong> ${escape(JOB_REPORT_REASONS[input.reason])}</p>${input.details ? `<p style="white-space:pre-wrap">${escape(input.details)}</p>` : ""}`
    + `<p><a href="${queue}" style="display:inline-block;padding:12px 18px;background:#be3455;color:white;border-radius:24px">Open the review queue</a></p></div>`;
  await Promise.all(admins.map(to => sendEmail({ to, subject: headline.replace(/[\r\n]/g, " ").slice(0, 200), html })
    .catch(error => console.error("Job report email failed", error))));
}
