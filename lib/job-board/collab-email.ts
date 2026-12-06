import { emailBrandMark } from "@/lib/email/brand";

/** Emails for verified work (designs: "Verified work — emails"). Pure builders; the caller sends them. */

export interface CollabMail { to: string; subject: string; html: string; text: string }
export type CollabMailer = (mail: CollabMail) => Promise<unknown>;

const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ").trim().slice(0, 200);
const wrap = (body: string, footer: string) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#292524;font-size:15px;line-height:1.6">${emailBrandMark()}${body}`
  + `<p style="margin-top:24px;padding-top:16px;border-top:1px solid #EFE2DB;font-size:12px;color:#625850">${footer}</p></div>`;
const button = (href: string, label: string) => `<a href="${escape(href)}" style="display:inline-block;padding:13px 20px;background:#be3455;color:#ffffff;border-radius:8px;font-weight:600;text-decoration:none">${escape(label)}</a>`;
const ghost = (href: string, label: string) => `<a href="${escape(href)}" style="display:inline-block;padding:12px 20px;border:1px solid #D9C6BC;color:#1A1614;border-radius:8px;font-weight:600;text-decoration:none">${escape(label)}</a>`;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function confirmationRequestEmail(input: { to: string; creatorName: string; company: string; jobTitle: string; appliedAt: string; note: string | null; url: string; days: number }): CollabMail {
  const first = input.creatorName.split(/\s+/)[0] || input.creatorName;
  const subject = oneLine(`Did you hire ${input.creatorName} for “${input.jobTitle}”?`);
  const html = wrap(
    `<p>Hi ${escape(input.company)},</p><p>On ${shortDate(input.appliedAt)}, <strong>${escape(input.creatorName)}</strong> applied to your listing <strong>${escape(input.jobTitle)}</strong> through ugc.community. ${escape(first)} says you hired them and asked us to check.</p>`
    + (input.note ? `<p style="padding:12px 14px;border-radius:8px;background:#FFF7F4;font-size:14px">“${escape(input.note)}” — ${escape(first)}</p>` : "")
    + `<p>${button(`${input.url}?answer=yes`, `Yes, we hired ${first}`)} &nbsp; ${ghost(`${input.url}?answer=no`, "No")}</p>`
    + `<p style="font-size:14px;color:#625850">Takes 10 seconds, no account needed. The link works for ${input.days} days.</p>`,
    `You get this because this address received ${escape(first)}’s application. We send one reminder at most. <a href="${escape(input.url)}?report=1">Report this request</a>`);
  const text = `Hi ${input.company},\n\nOn ${shortDate(input.appliedAt)}, ${input.creatorName} applied to your listing "${input.jobTitle}" through ugc.community. ${first} says you hired them and asked us to check.\n\n${input.note ? `Note from ${first}: "${input.note}"\n\n` : ""}Answer here (no account needed, works for ${input.days} days): ${input.url}\n\nYou get this because this address received ${first}'s application. We send one reminder at most.`;
  return { to: input.to, subject, html, text };
}

export function confirmationReminderEmail(input: { to: string; creatorName: string; jobTitle: string; url: string }): CollabMail {
  const subject = oneLine(`Reminder: did you hire ${input.creatorName}?`);
  const html = wrap(`<p>${escape(input.creatorName)} is still waiting to hear whether you hired them for <strong>${escape(input.jobTitle)}</strong>.</p><p>${button(input.url, "Answer")}</p>`,
    "This is the last email about this request.");
  return { to: input.to, subject, html, text: `${input.creatorName} is still waiting to hear whether you hired them for "${input.jobTitle}".\n\nAnswer: ${input.url}\n\nThis is the last email about this request.` };
}

export function confirmedEmail(input: { to: string; creatorFirst: string; company: string; jobTitle: string; testimonial: string | null; byline: string | null; profileUrl: string }): CollabMail {
  const subject = oneLine(`${input.company} confirmed your hire`);
  const html = wrap(
    `<p>Nice work, ${escape(input.creatorFirst)}.</p><p>${escape(input.company)} confirmed they hired you for <strong>${escape(input.jobTitle)}</strong>. It now shows on your profile as verified work${input.testimonial ? ", with what they wrote:" : "."}</p>`
    + (input.testimonial ? `<p style="padding:12px 14px;border-radius:8px;background:#E9F8EE;color:#0B4723;font-size:14px">“${escape(input.testimonial)}”${input.byline ? ` — ${escape(input.byline)}` : ""}</p>` : "")
    + `<p>${button(input.profileUrl, "See your profile")}</p><p style="font-size:14px;color:#625850">Got a video from this job? Add it to your portfolio and link it to the verified job.</p>`,
    "You can hide this job from your profile in your dashboard, under Verified work.");
  return { to: input.to, subject, html, text: `${input.company} confirmed they hired you for "${input.jobTitle}". It now shows on your profile as verified work.\n\n${input.testimonial ? `"${input.testimonial}"${input.byline ? ` — ${input.byline}` : ""}\n\n` : ""}See your profile: ${input.profileUrl}` };
}

export function declinedEmail(input: { to: string; company: string; jobTitle: string }): CollabMail {
  const subject = oneLine(`${input.company} didn’t confirm the hire`);
  const html = wrap(`<p>${escape(input.company)} said they didn’t hire you for <strong>${escape(input.jobTitle)}</strong>. Nothing was added to your profile, and no one else sees this answer.</p>`,
    "Think it’s a mistake? Reply to this email.");
  return { to: input.to, subject, html, text: `${input.company} said they didn't hire you for "${input.jobTitle}". Nothing was added to your profile, and no one else sees this answer.` };
}

export function moderationEmail(input: { to: string; subject: string; body: string }): CollabMail {
  return { to: input.to, subject: oneLine(input.subject), html: wrap(`<p style="white-space:pre-wrap">${escape(input.body)}</p>`, "Questions? Reply to this email."), text: input.body };
}
