import type { D1Database } from "@/cloudflare-env";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import { PUBLIC_CREATOR, creatorProfileSchema } from "@/lib/job-board/profiles";
import { addDays, fromRow, todayIn, type AvailabilityRow } from "@/lib/job-board/availability";
import { creatorsEmail, digestEmail, LIST_SENDER, unsubscribeHeaders, type DigestCreator, type DigestJob, type DigestSpotlight } from "./emails";
import type { EmailList } from "./lists";

/** Fewer than this, and the week is skipped: an empty email teaches people to ignore us. */
export const MIN_DIGEST_JOBS = 3;
export const MIN_DIGEST_CREATORS = 3;
export const MAX_DIGEST_JOBS = 12;
export const MAX_DIGEST_CREATORS = 12;
/** Sends per list per cron run (every 10 minutes), well under the Worker's subrequest limit. */
export const DIGEST_BATCH = 50;
/** Monday 14:00 UTC (9 AM Eastern in winter). Sending stops 24 hours later: a late Monday email is worse than none. */
const SEND_HOUR_UTC = 14, WINDOW_MS = 24 * 3_600_000, WEEK_MS = 7 * 86_400_000;

function editionAt(monday: Date) {
  return { edition: monday.toISOString().slice(0, 10), start: new Date(monday.getTime() + SEND_HOUR_UTC * 3_600_000) };
}
function mondayOf(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCDay() + 6) % 7));
}
/** The edition being sent now, or null outside the Monday window. `start` is when sending opens. */
export function currentEdition(now = new Date()) {
  const edition = editionAt(mondayOf(now));
  if (now < edition.start || now.getTime() - edition.start.getTime() >= WINDOW_MS) return null;
  return edition;
}
/** The edition sending now, else the next one to open. What the admin page plans and previews. */
export function upcomingEdition(now = new Date()) {
  const edition = editionAt(mondayOf(now));
  return now.getTime() - edition.start.getTime() < WINDOW_MS ? edition : editionAt(new Date(mondayOf(now).getTime() + WEEK_MS));
}

/**
 * Jobs for the Monday jobs email: published in the 7 days before the edition opened, plus any listing featured when
 * it opens (a paid Featured listing goes in every Monday email sent while it's featured). Still open now; featured first.
 */
export async function digestJobs(db: D1Database, start: Date, now = new Date()) {
  const since = new Date(start.getTime() - WEEK_MS).toISOString(), opened = start.toISOString(), at = now.toISOString();
  const { results } = await db.prepare(`SELECT id, title, company, deliverables, compensation_type, compensation_text, cash_amount, closing_at, featured_until
    FROM board_jobs WHERE ${VISIBLE} AND published_at<? AND (published_at>=? OR featured_until>?)
    ORDER BY CASE WHEN featured_until>? THEN 0 ELSE 1 END, published_at DESC, id LIMIT ?`)
    .bind(...visibleBindings(at), opened, since, opened, opened, MAX_DIGEST_JOBS).all<DigestJob & { cash_amount: number | null }>();
  return results;
}

/** This edition's creator spotlight, while the creator is still listed in the public directory. */
export async function digestSpotlight(db: D1Database, edition: string): Promise<DigestSpotlight | null> {
  const row = await db.prepare(`SELECT s.blurb, p.profile_json, p.public_slug, u.image FROM email_spotlights s
    JOIN board_creator_profiles p ON p.user_id=s.creator_user_id JOIN users u ON u.id=p.user_id
    WHERE s.edition=? AND p.searchable=1 AND p.public_slug IS NOT NULL AND u.status='active'`).bind(edition)
    .first<{ blurb: string; profile_json: string; public_slug: string; image: string | null }>();
  if (!row) return null;
  const profile = creatorProfileSchema.safeParse(JSON.parse(row.profile_json));
  if (!profile.success) return null;
  const image = row.image && /^https:\/\//.test(row.image) ? row.image : null;
  return { name: profile.data.name, niches: profile.data.niches, headline: profile.data.headline, slug: row.public_slug, blurb: row.blurb, image };
}

/**
 * Creators for the brands' email: listed in the public directory, sharing their calendar, with at least one open or
 * limited day in the 7 days from the edition (in their own time zone). Soonest opening first.
 * Only what their public profile and shared calendar already show; booked and away days never leave the server.
 */
export async function digestCreators(db: D1Database, start: Date): Promise<DigestCreator[]> {
  const { results } = await db.prepare(`SELECT p.profile_json, p.public_slug, a.* ${PUBLIC_CREATOR.replace("FROM board_creator_profiles p", "FROM board_creator_profiles p JOIN board_creator_availability a ON a.user_id=p.user_id")} AND a.shared=1`)
    .all<AvailabilityRow & { profile_json: string; public_slug: string }>();
  const creators: (DigestCreator & { first: string })[] = [];
  for (const row of results) {
    try {
      const availability = fromRow(row), profile = creatorProfileSchema.parse(JSON.parse(row.profile_json));
      const from = todayIn(availability.timezone, start);
      const openDays = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter(key => availability.days[key] === "open" || availability.days[key] === "limited");
      if (openDays.length) creators.push({ name: profile.name, headline: profile.headline, niches: profile.niches, location: profile.location, slug: row.public_slug, openDays, first: openDays[0] });
    } catch { /* A bad row is left out, not the whole email. */ }
  }
  return creators.sort((a, b) => a.first.localeCompare(b.first) || b.openDays.length - a.openDays.length || a.slug.localeCompare(b.slug))
    .slice(0, MAX_DIGEST_CREATORS).map(({ first: _first, ...creator }) => { void _first; return creator; });
}

export type EditionContent =
  | { list: "jobs"; ready: boolean; items: number; jobs: Awaited<ReturnType<typeof digestJobs>>; spotlight: DigestSpotlight | null }
  | { list: "creators"; ready: boolean; items: number; creators: DigestCreator[] };

/** What an edition of a list would contain, and whether it has enough to send. */
export async function editionContent(db: D1Database, list: EmailList, start: Date, now = new Date()): Promise<EditionContent> {
  if (list === "creators") {
    const creators = await digestCreators(db, start);
    return { list, ready: creators.length >= MIN_DIGEST_CREATORS, items: creators.length, creators };
  }
  const [jobs, spotlight] = await Promise.all([digestJobs(db, start, now), digestSpotlight(db, start.toISOString().slice(0, 10))]);
  return { list, ready: jobs.length >= MIN_DIGEST_JOBS, items: jobs.length, jobs, spotlight };
}

export function renderEdition(content: EditionContent, options: { edition: string; now: Date; unsubscribeUrl: string; preferencesUrl: string; signedUpAt: string; postalAddress: string; origin?: string }) {
  return content.list === "jobs"
    ? digestEmail({ ...options, jobs: content.jobs, spotlight: content.spotlight })
    : creatorsEmail({ ...options, creators: content.creators });
}

export type DigestSend = (message: { to: string; subject: string; html: string; text: string; headers: Record<string, string>; from: typeof LIST_SENDER }) => Promise<string>;
export interface DigestError extends Error { code?: string }

export interface EditionFooter { unsubscribeUrl: string; preferencesUrl: string; signedUpAt: string; postalAddress: string; origin: string }
type Rendered = { subject: string; html: string; text: string };

/**
 * Sends one edition of a list email to the next batch of confirmed subscribers. Called from the 10-minute cron, so a
 * big list finishes over several runs. Each address gets an edition at most once: the send row is claimed before the
 * email goes out, and only a send refused before acceptance is released for the next run.
 * Goes to people who confirmed before the edition opened (`opensAt`); `render` must give everyone the same content.
 */
export async function sendEditionBatch(db: D1Database, send: DigestSend, options: { list: EmailList; edition: string; opensAt: Date; postalAddress: string; origin: string; now: Date; render: (footer: EditionFooter) => Rendered }) {
  const { list, edition, origin, now } = options;
  const { results: recipients } = await db.prepare(`SELECT s.id, s.email, s.token, s.confirmed_at FROM email_subscribers s
    WHERE s.list=? AND s.status='subscribed' AND s.confirmed_at<?
      AND NOT EXISTS (SELECT 1 FROM email_sends e WHERE e.subscriber_id=s.id AND e.edition=?)
    ORDER BY s.confirmed_at, s.id LIMIT ?`).bind(list, options.opensAt.toISOString(), edition, DIGEST_BATCH).all<{ id: string; email: string; token: string; confirmed_at: string }>();
  let sent = 0, failed = 0;
  for (const recipient of recipients) {
    const claimed = await db.prepare("INSERT INTO email_sends (subscriber_id, edition, status, sent_at) VALUES (?, ?, 'sending', ?) ON CONFLICT DO NOTHING")
      .bind(recipient.id, edition, now.toISOString()).run();
    if (!claimed.meta.changes) continue;
    const token = encodeURIComponent(recipient.token);
    const message = options.render({ unsubscribeUrl: `${origin}/email/unsubscribe?token=${token}`, preferencesUrl: `${origin}/dashboard/settings#email`, signedUpAt: recipient.confirmed_at, postalAddress: options.postalAddress, origin });
    try {
      const messageId = await send({ to: recipient.email, from: LIST_SENDER, headers: unsubscribeHeaders(`${origin}/api/email/unsubscribe?token=${token}`), ...message });
      await db.prepare("UPDATE email_sends SET status='sent', message_id=? WHERE subscriber_id=? AND edition=?").bind(messageId, recipient.id, edition).run();
      sent++;
    } catch (error) {
      const { code } = (error || {}) as DigestError;
      if (code === "E_RATE_LIMIT_EXCEEDED" || code === "E_DAILY_LIMIT_EXCEEDED") {
        // Refused before acceptance, so nothing reached the inbox: release it for a later run and stop for now.
        await db.prepare("DELETE FROM email_sends WHERE subscriber_id=? AND edition=? AND status='sending'").bind(recipient.id, edition).run();
        return { status: "throttled" as const, list, edition, sent, failed, code };
      }
      // Rejected (suppressed, invalid) or outcome unknown: never resend, so nobody gets an edition twice.
      await db.prepare("UPDATE email_sends SET status='failed' WHERE subscriber_id=? AND edition=?").bind(recipient.id, edition).run();
      failed++;
    }
  }
  return { status: "sent" as const, list, edition, sent, failed, remaining: recipients.length === DIGEST_BATCH };
}

/** Sends this week's Monday email for one list to the next batch of confirmed subscribers (see sendEditionBatch). */
export async function sendDigestBatch(db: D1Database, send: DigestSend, options: { list?: EmailList; postalAddress?: string; origin?: string; now?: Date }) {
  const now = options.now ?? new Date(), list = options.list ?? "jobs";
  const edition = currentEdition(now);
  if (!edition) return { status: "outside-window" as const };
  // CAN-SPAM requires a postal address on bulk mail; without one configured, nothing goes out.
  if (!options.postalAddress?.trim()) return { status: "no-postal-address" as const };
  const content = await editionContent(db, list, edition.start, now);
  if (!content.ready) return { status: "skipped" as const, list, items: content.items };
  const result = await sendEditionBatch(db, send, {
    list, edition: edition.edition, opensAt: edition.start, postalAddress: options.postalAddress, origin: options.origin ?? "https://ugc.community", now,
    // Rendered as of the opening, so every batch shows the same Featured badges and dates.
    render: footer => renderEdition(content, { ...footer, edition: edition.edition, now: edition.start }),
  });
  return result.status === "sent" ? { ...result, items: content.items } : result;
}
