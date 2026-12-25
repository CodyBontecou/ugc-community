import { PAY_LABELS } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { formatShortDate } from "@/lib/job-board/dates";
import type { EmailList } from "./lists";

/** The sender for list email; must be in the EMAIL binding's allowed_sender_addresses (wrangler.jsonc). */
export const LIST_SENDER = { email: "jobs@ugc.community", name: "ugc.community" };
export const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const MONO = "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SUNSET = "background:#FF9A8B;background-image:linear-gradient(120deg,#FFC65C 0%,#FF9A8B 50%,#FF6B95 100%)";

/** One-click unsubscribe headers (RFC 8058). Gmail and Yahoo require them on bulk mail. */
export function unsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

const LIST_COPY: Record<EmailList, { subject: string; heading: string; body: string }> = {
  jobs: {
    subject: "Confirm your Monday jobs email",
    heading: "One click to start getting jobs",
    body: "Confirm this address and we’ll send you new reviewed UGC jobs every Monday, with pay, deliverables and closing dates up front, plus a short note once a month on what’s new for creators.",
  },
  creators: {
    subject: "Confirm your weekly list of available creators",
    heading: "One click to get the creator list",
    body: "Confirm this address and we’ll email you a weekly list of creators who are open to work, with links to their profiles, plus a short note once a month on what’s new for brands.",
  },
};

export function shell(inner: string, footer: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#F4EEEA;${FONT};color:#1A1614">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#F4EEEA"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E4D6CE;border-radius:12px">
<tr><td style="height:3px;font-size:0;line-height:0;border-radius:12px 12px 0 0;${SUNSET}">&nbsp;</td></tr>
${inner}
<tr><td style="padding:20px 36px 28px;border-top:1px solid #EFE2DB;font-size:12px;line-height:1.6;color:#625850">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}
const brand = `<p style="margin:0 0 28px;font-size:16px;font-weight:600;color:#1A1614"><img src="https://ugc.community/icon.png" alt="" width="24" height="24" style="vertical-align:middle;border:0;margin-right:8px">ugc.community</p>`;

export function confirmationEmail(list: EmailList, confirmUrl: string) {
  const copy = LIST_COPY[list];
  const html = shell(`<tr><td style="padding:36px 36px 28px">${brand}
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em">${copy.heading}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#453D37">${copy.body}</p>
<a href="${escape(confirmUrl)}" style="display:inline-block;padding:14px 24px;border-radius:6px;${SUNSET};color:#1A1614;font-weight:600;font-size:15px;text-decoration:none">Confirm My Email</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.55;color:#625850">Didn’t ask for this? Ignore it: we’ll remind you once, then stop. The link works for 7 days.</p>
</td></tr>`, "You got this because someone entered this address at ugc.community.");
  const text = `${copy.heading}\n\n${copy.body}\n\nConfirm your email: ${confirmUrl}\n\nDidn’t ask for this? Ignore it: we’ll remind you once, then stop. The link works for 7 days.`;
  return { subject: copy.subject, html, text };
}

/** The one reminder, a day later, for a sign-up that hasn't been confirmed (confirm-reminder.ts). */
export function confirmReminderEmail(list: EmailList, { confirmUrl, stopUrl, postalAddress }: { confirmUrl: string; stopUrl: string; postalAddress: string }) {
  const [subject, body] = list === "jobs"
    ? ["Still want the Monday jobs email?", "You asked for new UGC jobs every Monday, but this address isn’t confirmed yet, so nothing will arrive. One click fixes that."]
    : ["Still want the weekly creator list?", "You asked for a weekly list of creators who are open to work, but this address isn’t confirmed yet, so nothing will arrive. One click fixes that."];
  const note = "This is the only reminder. If you didn’t ask for this or changed your mind, ignore it and we won’t email you again. The link works for 7 days.";
  const html = shell(`<tr><td style="padding:36px 36px 28px">${brand}
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em">${subject}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#453D37">${body}</p>
<a href="${escape(confirmUrl)}" style="${buttonStyle}">Confirm My Email</a>
<p style="margin:24px 0 0;font-size:13px;line-height:1.55;color:#625850">${note}</p>
</td></tr>`, `You got this because someone entered this address at ugc.community. <a href="${escape(stopUrl)}" style="color:#625850">Don’t email me about this</a>.<br>ugc.community · ${escape(postalAddress)}`);
  const text = `${subject}\n\n${body}\n\nConfirm your email: ${confirmUrl}\n\n${note}\n\nDon’t email me about this: ${stopUrl}\nugc.community · ${postalAddress}`;
  return { subject, html, text };
}

export interface DigestJob { id: string; title: string; company: string; deliverables: string; compensation_type: string; compensation_text: string; closing_at: string | null; featured_until?: string | null }
const PILL: Record<string, [string, string]> = {
  cash: ["#E9F8EE", "#0F6B33"], mixed: ["#EAF2FF", "#0A54C2"], performance_only: ["#FFF4E0", "#8A4B00"],
  affiliate: ["#F4ECFF", "#6B2FC2"], gifted_or_unpaid: ["#FFF5F3", "#453D37"], unspecified: ["#FFF5F3", "#453D37"],
};

/** "4 UGC jobs this week, up to $600" when a cash amount is known. Not "new": a featured listing can appear two weeks running. */
export function digestSubject(jobs: (DigestJob & { cash_amount?: number | null })[]) {
  const top = Math.max(0, ...jobs.map(job => Number(job.cash_amount) || 0));
  return `${jobs.length} UGC ${jobs.length === 1 ? "job" : "jobs"} this week${top > 0 ? `, up to $${top.toLocaleString("en-US")}` : ""}`;
}

/** One job in a list email: title, company and deliverables, pay, pay type and closing date. Featured rows are boxed. */
export function jobRowHtml(job: DigestJob, featured: boolean, now: Date, href: string) {
  const pay = compensationSummary(job.compensation_text || "", job.compensation_type);
  const [bg, fg] = PILL[job.compensation_type] || PILL.unspecified;
  const closes = job.closing_at ? `closes ${formatShortDate(job.closing_at, now)}` : "";
  const box = featured ? "border:2px solid #FF9A8B;border-radius:12px;padding:18px 20px" : "border-top:1px solid #F4EAE5;padding:16px 0";
  return `<tr><td style="padding:${featured ? "0 0 8px" : "0"}"><a href="${escape(href)}" style="display:block;${box};color:#1A1614;text-decoration:none">
${featured ? `<span style="display:inline-block;margin-bottom:8px;padding:3px 8px;border-radius:999px;background:#FFE7A3;color:#7A3412;font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase">Featured</span><br>` : ""}
<span style="display:block;font-size:${featured ? 17 : 15}px;font-weight:600;line-height:1.35">${escape(job.title)}</span>
<span style="display:block;margin:2px 0 8px;font-size:13px;color:#625850">${escape(job.company)}${job.deliverables ? ` · ${escape(job.deliverables.split("\n")[0].slice(0, 90))}` : ""}</span>
<span style="${MONO};font-size:14px;font-weight:500">${escape(pay)}</span>&nbsp;&nbsp;<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${bg};color:${fg};font-size:12px">${escape(PAY_LABELS[job.compensation_type] || "Pay not specified")}</span>${closes ? `&nbsp;&nbsp;<span style="${MONO};font-size:12px;color:#625850">${closes}</span>` : ""}
</a></td></tr>`;
}
/** The plain-text version of a job row. */
export function jobRowText(job: DigestJob, featured: boolean, now: Date, href: string) {
  return `${featured ? "[Featured] " : ""}${job.title}\n${job.company} · ${compensationSummary(job.compensation_text || "", job.compensation_type)}${job.closing_at ? ` · closes ${formatShortDate(job.closing_at, now)}` : ""}\n${href}`;
}

export interface DigestSpotlight { name: string; niches: string; headline: string; slug: string; blurb: string; image: string | null }
export interface DigestCreator { name: string; headline: string; niches: string; location: string; slug: string; openDays: string[] }
export interface FooterOptions { unsubscribeUrl: string; preferencesUrl: string; signedUpAt: string; postalAddress: string }
const editionDate = (edition: string) => new Date(`${edition}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export function listFooter({ unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress }: FooterOptions): { html: string; text: string } {
  const signed = new Date(signedUpAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return {
    html: `You get this because you signed up at ugc.community on ${signed}.<br><a href="${escape(unsubscribeUrl)}" style="color:#625850">Unsubscribe</a> · <a href="${escape(preferencesUrl)}" style="color:#625850">Email preferences</a><br>ugc.community · ${escape(postalAddress)}`,
    text: `You get this because you signed up at ugc.community on ${signed}.\nUnsubscribe: ${unsubscribeUrl}\nEmail preferences: ${preferencesUrl}\nugc.community · ${postalAddress}`,
  };
}
export const header = (date: string) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td>${brand.replace("margin:0 0 28px", "margin:0")}</td><td align="right" style="${MONO};font-size:12px;color:#625850">${date}</td></tr></table>`;
export const buttonStyle = "display:inline-block;padding:12px 18px;border-radius:6px;background:#1A1614;color:#FFFFFF;font-weight:500;font-size:14px;text-decoration:none";

function spotlightBlock(spotlight: DigestSpotlight, origin: string) {
  const url = `${origin}/ugc-creators/${encodeURIComponent(spotlight.slug)}?utm_source=email&utm_medium=email&utm_campaign=monday-jobs-spotlight`;
  const initial = escape(spotlight.name.trim().charAt(0).toUpperCase() || "U");
  const avatar = spotlight.image
    ? `<img src="${escape(spotlight.image)}" alt="" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:999px;border:0;object-fit:cover">`
    : `<span style="display:block;width:44px;height:44px;border-radius:999px;${SUNSET};color:#1A1614;font-size:18px;font-weight:600;line-height:44px;text-align:center">${initial}</span>`;
  const html = `<tr><td style="padding:0 36px 28px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#FFF5F3;border-radius:12px"><tr><td style="padding:20px 22px">
<p style="margin:0 0 12px;${MONO};font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#7A3412">Creator spotlight</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td valign="top" style="padding-right:14px">${avatar}</td><td valign="top">
<span style="display:block;font-size:16px;font-weight:600;line-height:1.3;color:#1A1614">${escape(spotlight.name)}</span>
<span style="display:block;margin-top:2px;font-size:13px;color:#625850">${escape(spotlight.niches || spotlight.headline)}</span></td></tr></table>
<p style="margin:12px 0 14px;font-size:14px;line-height:1.6;color:#453D37">${escape(spotlight.blurb)}</p>
<a href="${escape(url)}" style="font-size:14px;font-weight:600;color:#C4265F;text-decoration:underline">See ${escape(spotlight.name.trim().split(/\s+/)[0])}’s profile</a>
</td></tr></table></td></tr>`;
  const text = `CREATOR SPOTLIGHT: ${spotlight.name}${spotlight.niches ? ` (${spotlight.niches})` : ""}\n${spotlight.blurb}\n${url}`;
  return { html, text };
}

export function digestEmail({ jobs, spotlight = null, edition, now, unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress, origin = "https://ugc.community" }: { jobs: (DigestJob & { cash_amount?: number | null })[]; spotlight?: DigestSpotlight | null; edition: string; now: Date; origin?: string } & FooterOptions) {
  const date = editionDate(edition);
  // utm_content says which slot the row was in, so the job page can count featured email clicks (lib/analytics/observe-page.ts).
  const url = (id: string, featured: boolean) => `${origin}/jobs/${encodeURIComponent(id)}?utm_source=email&utm_medium=email&utm_campaign=monday-jobs&utm_content=${featured ? "featured" : "listing"}`;
  const row = (job: DigestJob, featured: boolean) => jobRowHtml(job, featured, now, url(job.id, featured));
  const featured = jobs.filter(job => job.featured_until && Date.parse(job.featured_until) > now.getTime());
  const rest = jobs.filter(job => !featured.includes(job));
  const footer = listFooter({ unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress });
  const spot = spotlight ? spotlightBlock(spotlight, origin) : null;
  const html = shell(`<tr><td style="padding:32px 36px 8px">
${header(date)}
<h1 style="margin:28px 0 8px;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-0.035em">This week’s jobs</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#453D37">Every brief below was reviewed before it went live. Tap one for the full brief and quick apply.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${featured.map(job => row(job, true)).join("")}${rest.map(job => row(job, false)).join("")}</table>
<p style="margin:0;padding:20px 0 28px;border-top:1px solid #F4EAE5"><a href="${origin}/jobs?utm_source=email&amp;utm_medium=email&amp;utm_campaign=monday-jobs" style="${buttonStyle}">See All Open Jobs</a></p>
</td></tr>${spot ? spot.html : ""}`, footer.html);
  const lines = [...featured, ...rest].map(job => jobRowText(job, featured.includes(job), now, url(job.id, featured.includes(job))));
  const text = `This week’s jobs (${date})\n\nEvery brief below was reviewed before it went live.\n\n${lines.join("\n\n")}\n\nSee all open jobs: ${origin}/jobs${spot ? `\n\n${spot.text}` : ""}\n\n${footer.text}`;
  return { subject: digestSubject(jobs), html, text };
}

/** "5 UGC creators open to work this week". */
export function creatorsSubject(creators: DigestCreator[]) {
  return `${creators.length} UGC ${creators.length === 1 ? "creator" : "creators"} open to work this week`;
}

/** The brands' Monday email: creators in the public directory with open days in the coming week. */
export function creatorsEmail({ creators, edition, unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress, origin = "https://ugc.community" }: { creators: DigestCreator[]; edition: string; now?: Date; origin?: string } & FooterOptions) {
  const date = editionDate(edition);
  const url = (slug: string) => `${origin}/ugc-creators/${encodeURIComponent(slug)}?utm_source=email&utm_medium=email&utm_campaign=monday-creators`;
  const days = (creator: DigestCreator) => `Open ${creator.openDays.slice(0, 3).map(editionDate).join(", ")}${creator.openDays.length > 3 ? ` +${creator.openDays.length - 3} more` : ""}`;
  const row = (creator: DigestCreator) => `<tr><td style="padding:0"><a href="${escape(url(creator.slug))}" style="display:block;border-top:1px solid #F4EAE5;padding:16px 0;color:#1A1614;text-decoration:none">
<span style="display:block;font-size:15px;font-weight:600;line-height:1.35">${escape(creator.name)}</span>
<span style="display:block;margin:2px 0 8px;font-size:13px;color:#625850">${escape(creator.headline)}${creator.location ? ` · ${escape(creator.location)}` : ""}</span>
<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#E9F8EE;color:#0F6B33;font-size:12px">${escape(days(creator))}</span>${creator.niches ? `&nbsp;&nbsp;<span style="font-size:12px;color:#625850">${escape(creator.niches.slice(0, 80))}</span>` : ""}
</a></td></tr>`;
  const footer = listFooter({ unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress });
  const html = shell(`<tr><td style="padding:32px 36px 8px">
${header(date)}
<h1 style="margin:28px 0 8px;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-0.035em">Creators open to work</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#453D37">These creators marked days open in the week ahead on their own calendars. Dates are in each creator’s time zone. Tap one for their profile, work and full calendar.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${creators.map(row).join("")}</table>
<p style="margin:0;padding:20px 0 28px;border-top:1px solid #F4EAE5"><a href="${origin}/ugc-creators?utm_source=email&amp;utm_medium=email&amp;utm_campaign=monday-creators" style="${buttonStyle}">Browse All Creators</a></p>
</td></tr>`, footer.html);
  const lines = creators.map(creator => `${creator.name}\n${creator.headline}${creator.location ? ` · ${creator.location}` : ""}\n${days(creator)}\n${url(creator.slug)}`);
  const text = `Creators open to work (${date})\n\nThese creators marked days open in the week ahead. Dates are in each creator’s time zone.\n\n${lines.join("\n\n")}\n\nBrowse all creators: ${origin}/ugc-creators\n\n${footer.text}`;
  return { subject: creatorsSubject(creators), html, text };
}
