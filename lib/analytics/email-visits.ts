import type { D1Database } from "@/cloudflare-env";
import type { EmailCampaign } from "../email-list/lists";

// Which of our emails a visit came from: the `email` property of page_view, set from the link's utm_campaign.
// Mail security scanners open every link in a real browser that runs our script, within minutes of a send. They load
// the page and nothing else, so a visit counts as a person's only when the page had focus for 2 seconds or someone
// clicked or typed. On 2026-12-14, 7 of the 9 visits from the first Monday email were a scanner's.

/** When page views began to carry `email`. Editions sent before this have no click data. */
export const EMAIL_VISITS_SINCE = "2026-12-26T00:00:00.000Z";
export const PERSON_SECONDS = 2;
export const PERSON_ACTIONS = ["apply_click", "navigation_click", "form_start", "form_submit", "profile_draft", "application_preview"] as const;
/** SQL aggregate over one session's events: true when a person was there. job_brief_open doesn't count: job pages send it on load. */
export const PERSON_SIGNAL = `(SUM(CASE WHEN name='page_engagement' THEN COALESCE(json_extract(properties,'$.seconds'),0) ELSE 0 END) >= ${PERSON_SECONDS}
  OR SUM(name IN (${PERSON_ACTIONS.map(name => `'${name}'`).join(",")})) > 0)`;

export type EmailVisits = { email: EmailCampaign; people: number; noActivity: number; applied: number };
/**
 * Visits per email whose landing falls in the window: by people, with no activity (scanners, instant closes), and
 * people who clicked Apply after landing.
 */
export async function emailVisits(db: D1Database, start: string, end: string): Promise<EmailVisits[]> {
  const { results } = await db.prepare(`WITH landed AS (
      SELECT session_id, json_extract(properties,'$.email') AS email, MIN(occurred_at) AS at FROM analytics_events
      WHERE name='page_view' AND origin='browser' AND received_at>=?1 AND received_at<?2 AND json_extract(properties,'$.email') IS NOT NULL
      GROUP BY session_id, email),
    visits AS (
      SELECT l.email, ${PERSON_SIGNAL} AS person, SUM(e.name='apply_click') > 0 AS applied
      FROM landed l JOIN analytics_events e ON e.session_id=l.session_id AND e.origin='browser' AND e.occurred_at>=l.at
      GROUP BY l.session_id, l.email)
    SELECT email, SUM(person) AS people, SUM(NOT person) AS noActivity, SUM(applied) AS applied FROM visits GROUP BY email ORDER BY people DESC, email`)
    .bind(start, end).all<EmailVisits>();
  return results;
}
