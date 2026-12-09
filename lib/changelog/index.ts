import type { D1Database } from "@/cloudflare-env";
import bundled from "@/content/changelog.generated.json";
import { buttonStyle, escape, header, listFooter, MONO, shell, type FooterOptions } from "@/lib/email-list/emails";
import { sendEditionBatch, type DigestSend } from "@/lib/email-list/digest";
import type { EmailList } from "@/lib/email-list/lists";
import { parseWeek, plainText, type Audience, type ChangelogEntry, type ChangelogWeek, type Inline } from "./parse";

export { AUDIENCES, type Audience, type ChangelogEntry, type ChangelogWeek, type Inline } from "./parse";

/**
 * The changelog: one file a week in content/changelog/ (drafted from merged PRs, approved in a PR), shown at /changelog
 * with a tab for creators and one for brands, and sent once a month to the existing email lists:
 * the "jobs" list (creators) gets the creators' entries and the "creators" list (brands) gets the brands' entries.
 */

/** Newest week first. */
export function changelogWeeks(source: { week: string; markdown: string }[] = bundled): ChangelogWeek[] {
  return source.map(({ week, markdown }) => parseWeek(week, markdown)).sort((a, b) => b.week.localeCompare(a.week));
}
/** Weeks with something for this audience, newest first. */
export const weeksFor = (audience: Audience, weeks = changelogWeeks()) => weeks.filter(week => week[audience].length > 0);

/** Which half of the changelog each email list gets. */
export const LIST_AUDIENCE: Record<EmailList, Audience> = { jobs: "creators", creators: "brands" };

export const weekLabel = (week: string, year = true) =>
  `Week of ${new Date(`${week}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" })}`;
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

// --- The monthly edition -----------------------------------------------------------------------------------------

/** First Thursday of the month, 14:00 UTC: away from the Monday emails, 9 AM Eastern in winter. Open for 24 hours. */
const SEND_HOUR_UTC = 14, WINDOW_MS = 24 * 3_600_000;
export interface ChangelogEdition { edition: string; month: string; start: Date }

function editionFor(year: number, monthIndex: number): ChangelogEdition {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const day = 1 + ((4 - first.getUTCDay() + 7) % 7);
  const covered = new Date(Date.UTC(year, monthIndex - 1, 1)).toISOString().slice(0, 7);
  // Its own key in email_sends, so it never collides with a Monday edition (a plain date).
  return { edition: `changelog-${covered}`, month: covered, start: new Date(Date.UTC(year, monthIndex, day, SEND_HOUR_UTC)) };
}
/** The edition sending now (it covers the previous calendar month), or null outside its window. */
export function currentChangelogEdition(now = new Date()): ChangelogEdition | null {
  const edition = editionFor(now.getUTCFullYear(), now.getUTCMonth());
  const since = now.getTime() - edition.start.getTime();
  return since >= 0 && since < WINDOW_MS ? edition : null;
}
/** The edition sending now, else the next one. What the admin page previews. */
export function upcomingChangelogEdition(now = new Date()): ChangelogEdition {
  const edition = editionFor(now.getUTCFullYear(), now.getUTCMonth());
  return now.getTime() - edition.start.getTime() < WINDOW_MS ? edition : editionFor(now.getUTCFullYear(), now.getUTCMonth() + 1);
}
/** The weeks an edition covers: those whose Monday falls in its month, oldest first, with entries for the audience. */
export const editionWeeks = (edition: ChangelogEdition, audience: Audience, weeks = changelogWeeks()) =>
  weeksFor(audience, weeks).filter(week => week.week.startsWith(edition.month)).sort((a, b) => a.week.localeCompare(b.week));

// --- The email ----------------------------------------------------------------------------------------------------

const absolute = (href: string, origin: string) => (href.startsWith("/") ? `${origin}${href}` : href);
function inlineHtml(parts: Inline[], origin: string) {
  return parts.map(part => {
    if (part.type === "strong") return `<strong>${escape(part.text)}</strong>`;
    if (part.type === "code") return `<span style="${MONO};font-size:13px">${escape(part.text)}</span>`;
    if (part.type === "link") return `<a href="${escape(absolute(part.href, origin))}" style="color:#C4265F;text-decoration:underline">${escape(part.text)}</a>`;
    return escape(part.text);
  }).join("");
}
function inlineText(parts: Inline[], origin: string) {
  return parts.map(part => (part.type === "link" ? `${part.text} (${absolute(part.href, origin)})` : part.text)).join("");
}
const entryHtml = (entry: ChangelogEntry, origin: string) =>
  `<tr><td style="padding:0 0 14px;font-size:15px;line-height:1.6;color:#453D37">${entry.title ? `<strong style="color:#1A1614">${escape(entry.title)}</strong> ` : ""}${inlineHtml(entry.body, origin)}</td></tr>`;
const entryText = (entry: ChangelogEntry, origin: string) => `- ${entry.title ? `${entry.title} ` : ""}${inlineText(entry.body, origin)}`;

export function changelogSubject(audience: Audience, edition: ChangelogEdition, count: number) {
  return `What’s new on ugc.community in ${monthName(edition.month)}: ${count} ${count === 1 ? "update" : "updates"} for ${audience}`;
}

export function changelogEmail({ audience, edition, weeks, origin = "https://ugc.community", ...footerOptions }: { audience: Audience; edition: ChangelogEdition; weeks: ChangelogWeek[]; origin?: string } & FooterOptions) {
  const month = monthName(edition.month), count = weeks.reduce((sum, week) => sum + week[audience].length, 0);
  const page = `${origin}/changelog?for=${audience}&utm_source=email&utm_medium=email&utm_campaign=changelog`;
  const intro = audience === "creators"
    ? "Here’s what changed for creators last month. This note comes once a month with your Monday jobs email."
    : "Here’s what changed for brands last month. This note comes once a month with your Monday creators email.";
  const footer = listFooter(footerOptions);
  const html = shell(`<tr><td style="padding:32px 36px 8px">
${header(month)}
<h1 style="margin:28px 0 8px;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-0.035em">What’s new in ${escape(month)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#453D37">${intro}</p>
${weeks.map(week => `<p style="margin:0 0 12px;padding-top:16px;border-top:1px solid #F4EAE5;${MONO};font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#625850">${escape(weekLabel(week.week, false))}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${week[audience].map(entry => entryHtml(entry, origin)).join("")}</table>`).join("\n")}
<p style="margin:0;padding:20px 0 28px;border-top:1px solid #F4EAE5"><a href="${escape(page)}" style="${buttonStyle}">See the Full Changelog</a></p>
</td></tr>`, footer.html);
  const text = `What’s new in ${month}\n\n${intro}\n\n${weeks.map(week => `${weekLabel(week.week, false).toUpperCase()}\n${week[audience].map(entry => entryText(entry, origin)).join("\n")}`).join("\n\n")}\n\nSee the full changelog: ${page}\n\n${footer.text}`;
  return { subject: changelogSubject(audience, edition, count), html, text };
}

/** Plain text of an entry, for previews and meta descriptions. */
export const entrySummary = (entry: ChangelogEntry) => `${entry.title ? `${entry.title} ` : ""}${plainText(entry.body)}`.trim();

// --- Sending ------------------------------------------------------------------------------------------------------

/**
 * Sends this month's changelog for one list to the next batch of its confirmed subscribers, during the first-Thursday
 * window. Same plumbing and guarantees as the Monday emails (sendEditionBatch): once per person, postal address required.
 * Skipped when the month has nothing for that list's audience.
 */
export async function sendChangelogBatch(db: D1Database, send: DigestSend, options: { list: EmailList; postalAddress?: string; origin?: string; now?: Date; weeks?: ChangelogWeek[] }) {
  const now = options.now ?? new Date(), edition = currentChangelogEdition(now);
  if (!edition) return { status: "outside-window" as const };
  if (!options.postalAddress?.trim()) return { status: "no-postal-address" as const };
  const audience = LIST_AUDIENCE[options.list], weeks = editionWeeks(edition, audience, options.weeks);
  if (!weeks.length) return { status: "skipped" as const, list: options.list, edition: edition.edition };
  return sendEditionBatch(db, send, {
    list: options.list, edition: edition.edition, opensAt: edition.start, postalAddress: options.postalAddress, origin: options.origin ?? "https://ugc.community", now,
    render: footer => changelogEmail({ ...footer, audience, edition, weeks }),
  });
}
