import type { D1Database } from "@/cloudflare-env";
import { creatorViewReport, type CreatorViewReport } from "./creator-views";
import { RETENTION_DAYS } from "./browser";

/** The first full local day (UTC−4) with creator_profile_view events; nothing was counted before it (docs/analytics.md). */
export const CREATOR_VIEWS_SINCE = "2026-12-08T04:00:00.000Z";

export type Tally = { current: number; previous: number };
export type CreatorAnalytics = {
  views: CreatorViewReport;
  /** Whether views were counted, and are still kept, for the whole period before this one. Without that, "up 100%" would be made up. */
  comparable: boolean;
  /** Set when counting started inside this period. */
  countedSince: string | null;
  /** Sent through ugc.community. `seen`: of this period's, how many the brand has opened (board_applications.seen_at). */
  applications: Tally & { seen: number };
  /** Emails from brands inviting this creator to apply (board_invites). */
  invites: Tally;
};

/** What a creator sees about their own profile on /dashboard/analytics. The caller passes the signed-in creator's own id and slug. */
export async function creatorAnalytics(db: D1Database, userId: string, slug: string, requestedDays = 30, now = new Date()): Promise<CreatorAnalytics> {
  if (!userId) throw new Error("Account is required");
  const views = await creatorViewReport(db, slug, requestedDays, now);
  const prior = new Date(now.getTime() - views.days * 2 * 86400_000).toISOString();
  const kept = new Date(now.getTime() - RETENTION_DAYS * 86400_000).toISOString();
  const window = [views.startsAt, prior, views.startsAt, userId, prior, views.endsAt];
  const [applications, invites] = await Promise.all([
    db.prepare(`SELECT COALESCE(SUM(created_at>=?),0) AS current, COALESCE(SUM(created_at>=? AND created_at<?),0) AS previous, COALESCE(SUM(created_at>=? AND seen_at IS NOT NULL),0) AS seen
      FROM board_applications WHERE user_id=? AND status='sent' AND created_at>=? AND created_at<?`).bind(views.startsAt, prior, views.startsAt, views.startsAt, userId, prior, views.endsAt).first<Tally & { seen: number }>(),
    db.prepare(`SELECT COALESCE(SUM(sent_at>=?),0) AS current, COALESCE(SUM(sent_at>=? AND sent_at<?),0) AS previous
      FROM board_invites WHERE creator_user_id=? AND sent_at>=? AND sent_at<?`).bind(...window).first<Tally>(),
  ]);
  return {
    views,
    comparable: prior >= CREATOR_VIEWS_SINCE && prior >= kept,
    countedSince: views.startsAt < CREATOR_VIEWS_SINCE ? CREATOR_VIEWS_SINCE : null,
    applications: { current: Number(applications?.current || 0), previous: Number(applications?.previous || 0), seen: Number(applications?.seen || 0) },
    invites: { current: Number(invites?.current || 0), previous: Number(invites?.previous || 0) },
  };
}
