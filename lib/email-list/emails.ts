import { PAY_LABELS } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { formatShortDate } from "@/lib/job-board/dates";
import type { EmailList } from "./store";

/** The sender for list email; must be in the EMAIL binding's allowed_sender_addresses (wrangler.jsonc). */
export const LIST_SENDER = { email: "jobs@ugc.community", name: "ugc.community" };
const escape = (text: string) => text.replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!);
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SUNSET = "background:#FF9A8B;background-image:linear-gradient(120deg,#FFC65C 0%,#FF9A8B 50%,#FF6B95 100%)";

/** One-click unsubscribe headers (RFC 8058). Gmail and Yahoo require them on bulk mail. */
export function unsubscribeHeaders(unsubscribeUrl: string): Record<string, string> {
  return { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

const LIST_COPY: Record<EmailList, { subject: string; heading: string; body: string }> = {
  jobs: {
    subject: "Confirm your Monday jobs email",
    heading: "One click to start getting jobs",
    body: "Confirm this address and we’ll send you new reviewed UGC jobs every Monday, with pay, deliverables and closing dates up front.",
  },
  creators: {
    subject: "Confirm your weekly list of available creators",
    heading: "One click to get the creator list",
    body: "Confirm this address and we’ll email you a weekly list of creators who are open to work, with links to their profiles.",
  },
};

function shell(inner: string, footer: string) {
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
<p style="margin:24px 0 0;font-size:13px;line-height:1.55;color:#625850">Didn’t ask for this? Ignore it and we won’t email you again. The link works for 7 days.</p>
</td></tr>`, "You got this because someone entered this address at ugc.community.");
  const text = `${copy.heading}\n\n${copy.body}\n\nConfirm your email: ${confirmUrl}\n\nDidn’t ask for this? Ignore it and we won’t email you again. The link works for 7 days.`;
  return { subject: copy.subject, html, text };
}

export interface DigestJob { id: string; title: string; company: string; deliverables: string; compensation_type: string; compensation_text: string; closing_at: string | null; featured_until: string | null }
const PILL: Record<string, [string, string]> = {
  cash: ["#E9F8EE", "#0F6B33"], mixed: ["#EAF2FF", "#0A54C2"], performance_only: ["#FFF4E0", "#8A4B00"],
  affiliate: ["#F4ECFF", "#6B2FC2"], gifted_or_unpaid: ["#FFF5F3", "#453D37"], unspecified: ["#FFF5F3", "#453D37"],
};

/** "4 new UGC jobs, up to $600" when a cash amount is known, else "4 new UGC jobs this week". */
export function digestSubject(jobs: (DigestJob & { cash_amount?: number | null })[]) {
  const top = Math.max(0, ...jobs.map(job => Number(job.cash_amount) || 0));
  return `${jobs.length} new UGC ${jobs.length === 1 ? "job" : "jobs"}${top > 0 ? `, up to $${top.toLocaleString("en-US")}` : " this week"}`;
}

export function digestEmail({ jobs, edition, now, unsubscribeUrl, preferencesUrl, signedUpAt, postalAddress, origin = "https://ugc.community" }: { jobs: (DigestJob & { cash_amount?: number | null })[]; edition: string; now: Date; unsubscribeUrl: string; preferencesUrl: string; signedUpAt: string; postalAddress: string; origin?: string }) {
  const date = new Date(`${edition}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const url = (id: string) => `${origin}/jobs/${encodeURIComponent(id)}?utm_source=email&utm_medium=email&utm_campaign=monday-jobs`;
  const row = (job: DigestJob, featured: boolean) => {
    const pay = compensationSummary(job.compensation_text || "", job.compensation_type);
    const [bg, fg] = PILL[job.compensation_type] || PILL.unspecified;
    const closes = job.closing_at ? `closes ${formatShortDate(job.closing_at, now)}` : "";
    const box = featured ? "border:2px solid #FF9A8B;border-radius:12px;padding:18px 20px" : "border-top:1px solid #F4EAE5;padding:16px 0";
    return `<tr><td style="padding:${featured ? "0 0 8px" : "0"}"><a href="${escape(url(job.id))}" style="display:block;${box};color:#1A1614;text-decoration:none">
${featured ? `<span style="display:inline-block;margin-bottom:8px;padding:3px 8px;border-radius:999px;background:#FFE7A3;color:#7A3412;font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase">Featured</span><br>` : ""}
<span style="display:block;font-size:${featured ? 17 : 15}px;font-weight:600;line-height:1.35">${escape(job.title)}</span>
<span style="display:block;margin:2px 0 8px;font-size:13px;color:#625850">${escape(job.company)}${job.deliverables ? ` · ${escape(job.deliverables.split("\n")[0].slice(0, 90))}` : ""}</span>
<span style="${MONO};font-size:14px;font-weight:500">${escape(pay)}</span>&nbsp;&nbsp;<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${bg};color:${fg};font-size:12px">${escape(PAY_LABELS[job.compensation_type] || "Pay not specified")}</span>${closes ? `&nbsp;&nbsp;<span style="${MONO};font-size:12px;color:#625850">${closes}</span>` : ""}
</a></td></tr>`;
  };
  const featured = jobs.filter(job => job.featured_until && Date.parse(job.featured_until) > now.getTime());
  const rest = jobs.filter(job => !featured.includes(job));
  const signed = new Date(signedUpAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const html = shell(`<tr><td style="padding:32px 36px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td>${brand.replace("margin:0 0 28px", "margin:0")}</td><td align="right" style="${MONO};font-size:12px;color:#625850">${date}</td></tr></table>
<h1 style="margin:28px 0 8px;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-0.035em">This week’s jobs</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#453D37">Every brief below was reviewed before it went live. Tap one for the full brief and quick apply.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${featured.map(job => row(job, true)).join("")}${rest.map(job => row(job, false)).join("")}</table>
<p style="margin:0;padding:20px 0 28px;border-top:1px solid #F4EAE5"><a href="${origin}/jobs?utm_source=email&amp;utm_medium=email&amp;utm_campaign=monday-jobs" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#1A1614;color:#FFFFFF;font-weight:500;font-size:14px;text-decoration:none">See All Open Jobs</a></p>
</td></tr>`, `You get this because you signed up at ugc.community on ${signed}.<br><a href="${escape(unsubscribeUrl)}" style="color:#625850">Unsubscribe</a> · <a href="${escape(preferencesUrl)}" style="color:#625850">Email preferences</a><br>ugc.community · ${escape(postalAddress)}`);
  const lines = [...featured, ...rest].map(job => `${featured.includes(job) ? "[Featured] " : ""}${job.title}\n${job.company} · ${compensationSummary(job.compensation_text || "", job.compensation_type)}${job.closing_at ? ` · closes ${formatShortDate(job.closing_at, now)}` : ""}\n${url(job.id)}`);
  const text = `This week’s jobs (${date})\n\nEvery brief below was reviewed before it went live.\n\n${lines.join("\n\n")}\n\nSee all open jobs: ${origin}/jobs\n\nYou get this because you signed up at ugc.community on ${signed}.\nUnsubscribe: ${unsubscribeUrl}\nEmail preferences: ${preferencesUrl}\nugc.community · ${postalAddress}`;
  return { subject: digestSubject(jobs), html, text };
}
