import { emailBrandMark } from "@/lib/email/brand";
import { sendEmail } from "@/lib/email/transport";
import type { Application } from "./applications";
import type { CreatorProfile } from "./profiles";
import { applicationSubject } from "./apply-state";
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
/** The creator's shared calendar, when they have one: a one-line summary and its link. */
export type EmailCalendar = { text: string; url: string } | null | undefined;
export function applicationEmailContent(application: Application, profile: CreatorProfile, calendar?: EmailCalendar) {
  const profileUrl = `https://ugc.community/applications/${application.id}/profile`;
  const details = [profile.headline, profile.bio, profile.location && `Location: ${profile.location}`, profile.niches && `Niches: ${profile.niches}`, profile.availability && `Availability: ${profile.availability}`].filter(Boolean).join("\n\n");
  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url);
  const text = `${profile.name} applied for ${application.job_title} at ${application.company}\n\n${application.message}\n\n${details}${calendar ? `\n\nAvailability: ${calendar.text}. See calendar: ${calendar.url}` : ""}\n\n${links.map(([label, url]) => `${label}: ${url}`).join("\n")}\n\nReply directly to this email to contact ${profile.name}.\n\nView creator profile on ugc.community: ${profileUrl}\n\nSent through ugc.community at the creator's request in response to your email-enabled listing.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:24px;color:#292524">${emailBrandMark()}<p>Application via ugc.community</p><h1>${escape(profile.name)}</h1><h2>${escape(application.job_title)} · ${escape(application.company)}</h2><p style="white-space:pre-wrap">${escape(application.message)}</p><hr><p style="white-space:pre-wrap">${escape(details)}</p>${calendar ? `<p><strong>Availability:</strong> ${escape(calendar.text)} · <a href="${escape(calendar.url)}">see calendar</a></p>` : ""}${links.map(([label, url]) => `<p><a href="${escape(url)}">${escape(label)}</a></p>`).join("")}<p>Reply directly to this email to contact the creator.</p><p><a href="${profileUrl}" style="display:inline-block;padding:14px 20px;background:#be3455;color:white;border-radius:24px">View creator profile on ugc.community</a></p><p style="font-size:12px">Sent at the creator's request in response to your email-enabled listing.</p></div>`;
  return { text, html };
}
export async function sendApplicationEmail(application: Application, profile: CreatorProfile, calendar?: EmailCalendar) {
  return sendEmail({
    to: application.recipient,
    replyTo: application.reply_email,
    subject: applicationSubject(application.job_title, profile.name),
    headers: { "X-Application-ID": application.id },
    ...applicationEmailContent(application, profile, calendar),
  });
}
