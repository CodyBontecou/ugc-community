import { emailBrandMark } from "@/lib/email/brand";
import { sendEmail } from "@/lib/email/transport";
import { REPORT_REASONS, type ReportReason } from "./space-moderation";

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);

/** Tells admins (ADMIN_EMAILS) that a space needs a look: on its first open report, and when reports hid it. */
export async function notifyAdminsOfSpaceReport(input: { name: string; reason: ReportReason; details: string; autoHidden: boolean; openReports: number }) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map(email => email.trim()).filter(Boolean);
  if (!admins.length) return;
  const queue = `${(process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "")}/dashboard/admin/spaces`;
  const headline = input.autoHidden ? `${input.name}’s space was hidden after ${input.openReports} reports` : `${input.name}’s space was reported`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<h1 style="font-size:20px">${escape(headline)}</h1>`
    + `<p><strong>Reason:</strong> ${escape(REPORT_REASONS[input.reason])}</p>${input.details ? `<p style="white-space:pre-wrap">${escape(input.details)}</p>` : ""}`
    + `<p><a href="${queue}" style="display:inline-block;padding:12px 18px;background:#be3455;color:white;border-radius:24px">Open the custom space queue</a></p></div>`;
  await Promise.all(admins.map(to => sendEmail({ to, subject: headline.replace(/[\r\n]/g, " ").slice(0, 200), html })
    .catch(error => console.error("Space report email failed", error))));
}

const SUBJECT_NAMES = { portfolio_item: "A portfolio video", testimonial: "A testimonial", collab_request: "A verification request", profile_images: "A creator’s profile photo or header" } as const;

/** Tells admins about the first open report on a portfolio video, testimonial, verification request or profile image. */
export async function notifyAdminsOfCommunityReport(input: { subject: keyof typeof SUBJECT_NAMES; reason: string }) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map(email => email.trim()).filter(Boolean);
  if (!admins.length) return;
  const queue = `${(process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "")}/dashboard/admin/community`;
  const headline = `${SUBJECT_NAMES[input.subject]} was reported`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<h1 style="font-size:20px">${escape(headline)}</h1>`
    + `<p><strong>Reason:</strong> ${escape(input.reason)}</p>`
    + `<p><a href="${queue}" style="display:inline-block;padding:12px 18px;background:#be3455;color:white;border-radius:24px">Open the community reports queue</a></p></div>`;
  await Promise.all(admins.map(to => sendEmail({ to, subject: headline, html }).catch(error => console.error("Community report email failed", error))));
}

/** Tells admins that a creator reported an invite to apply. The review page can stop the brand from inviting. */
export async function notifyAdminsOfInviteReport(input: { company: string; title: string; reason: string }) {
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map(email => email.trim()).filter(Boolean);
  if (!admins.length) return;
  const page = `${(process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "")}/dashboard/admin/invites`;
  const headline = `A creator reported an invite from ${input.company}`.replace(/[\r\n]+/g, " ").slice(0, 200);
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<h1 style="font-size:20px">${escape(headline)}</h1>`
    + `<p><strong>Listing:</strong> ${escape(input.title)}</p><p><strong>Reason:</strong> ${escape(input.reason)}</p>`
    + `<p><a href="${page}" style="display:inline-block;padding:12px 18px;background:#be3455;color:white;border-radius:24px">Review invites</a></p></div>`;
  await Promise.all(admins.map(to => sendEmail({ to, subject: headline, html }).catch(error => console.error("Invite report email failed", error))));
}
