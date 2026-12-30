import { emailBrandMark } from "@/lib/email/brand";
import { sendEmail } from "@/lib/email/transport";
import type { Application } from "./applications";
import { withFallbackNote } from "./brand-email";
import type { CreatorProfile } from "./profiles";
import { applicationSubject } from "./apply-state";
import { linkHandle, visibleRates } from "./profiles";
import { RATE_FIELDS, formatRate } from "./rates";
import { EMAIL_STATUSES, EMAIL_STATUS_ACTIONS } from "./applicant-inbox-terms";
import { applicantStatusLinks, type StatusLinks } from "./applicant-status-links";

/** Verified work and featured videos for the email. Links only: no thumbnails, so it reads the same in every client. */
export interface ApplicationEmailExtras { verified: number; featured: { title: string; platform: string; url: string }[] }
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
/** The creator's shared calendar, when they have one: a one-line summary and its link. */
export type EmailCalendar = { text: string; url: string } | null | undefined;
export function applicationEmailContent(application: Application, profile: CreatorProfile, calendar?: EmailCalendar, extras?: ApplicationEmailExtras, statusLinks?: StatusLinks | null) {
  const profileUrl = `https://ugc.community/applications/${application.id}/profile`;
  const first = profile.name.trim().split(/\s+/)[0] || profile.name;
  const rates = visibleRates(profile, "application");
  const rateLines = rates ? RATE_FIELDS.filter(field => !field.addOn && rates[field.key]).map(field => [field.key === "bundle3" ? "Bundle of 3" : field.label, `from ${formatRate(rates[field.key]!)}`]) : [];
  const verified = extras?.verified ? `${extras.verified} ${extras.verified === 1 ? "brand" : "brands"} confirmed hiring ${first} through ugc.community` : "";
  const featured = extras?.featured ?? [];
  const extraText = [rateLines.length ? rateLines.map(([label, value]) => `${label}: ${value}`).join("\n") : "", featured.length ? `Featured work:\n${featured.map(item => `${item.title} (${item.platform}): ${item.url}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
  const extraHtml = (verified ? `<p style="margin:0 0 12px;color:#0F5C2E">&#10003; ${escape(verified)}</p>` : "")
    + (rateLines.length ? `<table style="border-collapse:collapse;margin:8px 0">${rateLines.map(([label, value]) => `<tr><td style="padding:2px 16px 2px 0">${escape(label)}</td><td style="font-family:monospace">${escape(value)}</td></tr>`).join("")}</table>` : "")
    + (featured.length ? `<p><strong>Featured work</strong></p><ul>${featured.map(item => `<li><a href="${escape(item.url)}">${escape(item.title)}</a> · ${escape(item.platform)}</li>`).join("")}</ul><p><a href="${profileUrl}">See ${escape(first)}’s full portfolio</a></p>` : "");
  // Short facts, one per line under the bio in the HTML; the text version keeps them as paragraphs.
  const facts = [profile.location && `Location: ${profile.location}`, profile.niches && `Niches: ${profile.niches}`, profile.availability && `Availability: ${profile.availability}`].filter(Boolean) as string[];
  const details = [profile.headline, profile.bio, profile.location && `Location: ${profile.location}`, profile.niches && `Niches: ${profile.niches}`, profile.availability && `Availability: ${profile.availability}`].filter(Boolean).join("\n\n");
  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url);
  // The poster's applicant inbox (dashboard/postings/<job>/applicants); it asks the poster to sign in.
  const inboxUrl = `https://ugc.community/dashboard/postings/${encodeURIComponent(application.job_id)}/applicants`;
  const muted = "margin:0 0 12px;font-size:15px;line-height:1.6;color:#453D37";
  const button = "display:inline-block;padding:13px 22px;border-radius:8px;font-weight:600;text-decoration:none";
  // Labels the applicant without signing in (applicant-status-links.ts); the link's page asks before saving.
  const sortText = statusLinks ? `\n\nSort this applicant (only your team sees this):\n${EMAIL_STATUSES.map(status => `${EMAIL_STATUS_ACTIONS[status]}: ${statusLinks[status]}`).join("\n")}` : "";
  const sortHtml = statusLinks ? `
<p style="margin:24px 0 8px;font-size:14px;color:#453D37">Is ${escape(first)} right for this? Only your team sees your answer.</p>
<p style="margin:0">${EMAIL_STATUSES.map(status => `<a href="${escape(statusLinks[status])}" style="display:inline-block;margin:0 6px 8px 0;padding:10px 16px;border:1px solid #D9D2CD;border-radius:8px;font-size:14px;font-weight:600;color:#1A1614;text-decoration:none">${EMAIL_STATUS_ACTIONS[status]}</a>`).join("")}</p>` : "";
  const text = `${profile.name} applied for ${application.job_title} at ${application.company}\n\n${verified ? `${verified}\n\n` : ""}${application.message}\n\n${details}${extraText ? `\n\n${extraText}` : ""}${calendar ? `\n\nAvailability: ${calendar.text}. See calendar: ${calendar.url}` : ""}\n\n${links.map(([label, url]) => `${label}: ${url}`).join("\n")}\n\nReply directly to this email to contact ${profile.name}.\n\nView creator profile on ugc.community: ${profileUrl}\nSee and sort all applicants for this listing: ${inboxUrl}${sortText}\n\nSent through ugc.community at the creator's request in response to your email-enabled listing.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1A1614">${emailBrandMark()}
<p style="margin:20px 0 6px;font-size:13px;color:#625850">Application via ugc.community</p>
<h1 style="margin:0 0 4px;font-size:22px;line-height:1.3">${escape(profile.name)}</h1>
<p style="margin:0 0 16px;font-size:14px;color:#625850">${escape(application.job_title)} · ${escape(application.company)}</p>
<p style="margin:0 0 20px;padding:12px 16px;border-left:3px solid #E7DDD7;font-size:15px;line-height:1.6;color:#1A1614;white-space:pre-wrap">${escape(application.message)}</p>
<p style="margin:0 0 4px;font-size:15px;font-weight:600;color:#1A1614">${escape(profile.headline)}</p>
<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#453D37;white-space:pre-wrap">${escape([profile.bio, ...facts].filter(Boolean).join("\n"))}</p>${extraHtml}${calendar ? `<p style="${muted}"><strong>Availability:</strong> ${escape(calendar.text)} · <a href="${escape(calendar.url)}" style="color:#1A1614">see calendar</a></p>` : ""}
${links.length ? `<p style="${muted}">${links.map(([label, url]) => `${escape(label)}: <a href="${escape(url)}" style="color:#1A1614;font-weight:600">${escape(linkHandle(url, label))}</a>`).join("<br>")}</p>` : ""}
<p style="${muted}">Reply to this email to contact ${escape(first)} directly.</p>
<p style="margin:20px 0 8px"><a href="${profileUrl}" style="${button};background:#1A1614;color:#FFFFFF">View creator profile</a> <a href="${inboxUrl}" style="${button};border:1px solid #D9D2CD;color:#1A1614;margin-left:6px">See all applicants</a></p>${sortHtml}
<p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#625850">Sent through ugc.community at the creator's request, in response to your listing.</p></div>`;
  return { text, html };
}
export async function sendApplicationEmail(application: Application, profile: CreatorProfile, calendar?: EmailCalendar, extras?: ApplicationEmailExtras) {
  const content = applicationEmailContent(application, profile, calendar, extras, await applicantStatusLinks(process.env.BETTER_AUTH_SECRET, application.id));
  return sendEmail({
    to: application.recipient,
    replyTo: application.reply_email,
    subject: applicationSubject(application.job_title, profile.name),
    headers: { "X-Application-ID": application.id },
    ...(application.undeliverable ? withFallbackNote(content, { failed: application.undeliverable }) : content),
  });
}
