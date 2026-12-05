import type { D1Database } from "@/cloudflare-env";
import type { CreatorProfile } from "../profiles";
import { profileSocialHandles, socialHandle, type SocialPlatform } from "./handles";
import { SocialFetchError, type SocialPost, type SocialProvider } from "./providers";

/**
 * Refresh scheduling for creator social stats. A request is spent only when someone is likely to look and the data
 * has likely changed:
 * - Demand: applying, a brand opening an application and views of the shared profile raise a decaying demand score.
 *   Accounts nobody looks at stop being refreshed; a view brings them back (the page shows the cached numbers).
 * - Adaptive interval: each account's interval halves when a refresh finds new data and doubles when it does not.
 * - Change detection: the cheap profile call returns the post count; recent posts are fetched only when it changed
 *   or the post numbers are old enough to have moved.
 * - Budget: a daily credit cap and a per-run cap, spent on the accounts with the highest demand × overdue ratio.
 */

const HOUR = 3_600_000, DAY = 24 * HOUR;
export const MIN_TTL = DAY, MAX_TTL = 30 * DAY;
const DEMAND_HALF_LIFE = 7 * DAY;
/** Below this demand an account is dormant: it is not refreshed on a schedule. */
const DEMAND_FLOOR = 0.25;
const DEMAND_CAP = 20;
export const DEMAND = { apply: 5, brandView: 3, profileView: 2, profileSaved: 2 } as const;
/** Followers move this much, a new post appears, or recent views move this much: the refresh found new data. */
const FOLLOWER_CHANGE = 0.02, VIEWS_CHANGE = 0.1;
/** Accounts claimed by a run are not picked again for this long, so overlapping runs do not double-spend. */
const CLAIM_MS = 15 * 60_000;
const MAX_REFRESHES_PER_RUN = 25;
const RUNS_PER_DAY = 144;
export const DEFAULT_DAILY_CREDITS = 600;

export interface SocialAccount {
  user_id: string; platform: SocialPlatform; handle: string;
  followers: number | null; post_count: number | null; posts_json: string | null;
  profile_fetched_at: number | null; posts_fetched_at: number | null;
  ttl_ms: number; next_due_at: number; demand: number; demand_at: number; demand_until: number;
  fail_count: number; status: "ok" | "broken"; last_error: string | null;
}

export function decayedDemand(demand: number, demandAt: number, now: number) {
  return demand * 0.5 ** (Math.max(0, now - demandAt) / DEMAND_HALF_LIFE);
}
/** When demand falls below the floor; stored so the due query can skip dormant accounts in SQL. */
export function demandUntil(demand: number, now: number) {
  return demand <= DEMAND_FLOOR ? 0 : Math.round(now + DEMAND_HALF_LIFE * Math.log2(demand / DEMAND_FLOOR));
}
export function nextTtl(ttl: number, changed: boolean) {
  return Math.min(MAX_TTL, Math.max(MIN_TTL, changed ? ttl / 2 : ttl * 2));
}
/** Views on short videos mostly settle within two weeks; busy profiles get fresher post numbers. */
export function postsMaxAge(demand: number) {
  return demand >= 2 ? 3 * DAY : 14 * DAY;
}
/** Higher runs first: how overdue the account is, weighted by how much it is looked at. Never-fetched accounts lead. */
export function refreshPriority(account: Pick<SocialAccount, "profile_fetched_at" | "ttl_ms" | "demand" | "demand_at">, now: number) {
  const demand = decayedDemand(account.demand, account.demand_at, now);
  if (account.profile_fetched_at === null) return 1_000 + demand;
  return demand * ((now - account.profile_fetched_at) / account.ttl_ms);
}
const sumViews = (posts: SocialPost[]) => posts.reduce((total, post) => total + (post.views ?? 0), 0);
export function foundNewData(before: Pick<SocialAccount, "followers" | "post_count" | "posts_json">, after: { followers: number | null; postCount: number | null; posts?: SocialPost[] }) {
  if (before.post_count !== null && after.postCount !== null && before.post_count !== after.postCount) return true;
  if (before.followers !== null && after.followers !== null && Math.abs(after.followers - before.followers) >= Math.max(1, before.followers * FOLLOWER_CHANGE)) return true;
  if (after.posts && before.posts_json) {
    const old = JSON.parse(before.posts_json) as SocialPost[];
    if (after.posts[0]?.id !== old[0]?.id) return true;
    const oldViews = sumViews(old), newViews = sumViews(after.posts);
    if (Math.abs(newViews - oldViews) >= Math.max(1, oldViews * VIEWS_CHANGE)) return true;
  }
  return false;
}

/**
 * Match the account rows to the profile's links. A new or changed handle starts fresh, due now; links that were
 * removed lose their row. Call after every profile save.
 */
export async function syncSocialAccounts(db: D1Database, userId: string, profile: Pick<CreatorProfile, SocialPlatform>, now = Date.now(), demand: number = DEMAND.profileSaved) {
  const wanted = profileSocialHandles(profile);
  const existing = (await db.prepare("SELECT platform, handle, demand, demand_at FROM creator_social_accounts WHERE user_id=?").bind(userId)
    .all<Pick<SocialAccount, "platform" | "handle" | "demand" | "demand_at">>()).results;
  const statements = existing.filter(row => !wanted.some(item => item.platform === row.platform))
    .map(row => db.prepare("DELETE FROM creator_social_accounts WHERE user_id=? AND platform=?").bind(userId, row.platform));
  for (const { platform, handle } of wanted) {
    const row = existing.find(item => item.platform === platform);
    if (row?.handle === handle) continue;
    const score = Math.min(DEMAND_CAP, (row ? decayedDemand(row.demand, row.demand_at, now) : 0) + demand);
    statements.push(db.prepare(`INSERT INTO creator_social_accounts (user_id, platform, handle, next_due_at, demand, demand_at, demand_until)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, platform) DO UPDATE SET handle=excluded.handle, followers=NULL, post_count=NULL, posts_json=NULL,
        profile_fetched_at=NULL, posts_fetched_at=NULL, ttl_ms=${MIN_TTL}, next_due_at=excluded.next_due_at, demand=excluded.demand,
        demand_at=excluded.demand_at, demand_until=excluded.demand_until, fail_count=0, status='ok', last_error=NULL`)
      .bind(userId, platform, handle, now, score, now, demandUntil(score, now)));
  }
  statements.push(db.prepare("UPDATE board_creator_profiles SET social_synced_at=? WHERE user_id=?").bind(now, userId));
  await db.batch(statements);
}

/**
 * Someone is looking at (or about to see) this creator's stats. Raises demand on all their accounts; with
 * `freshWithin`, accounts whose numbers are older than that become due now.
 */
export async function recordSocialDemand(db: D1Database, userId: string, weight: number, options: { now?: number; freshWithin?: number } = {}) {
  const now = options.now ?? Date.now();
  const rows = (await db.prepare("SELECT platform, demand, demand_at, profile_fetched_at, next_due_at FROM creator_social_accounts WHERE user_id=? AND status='ok'").bind(userId)
    .all<Pick<SocialAccount, "platform" | "demand" | "demand_at" | "profile_fetched_at" | "next_due_at">>()).results;
  if (!rows.length) return;
  await db.batch(rows.map(row => {
    const score = Math.min(DEMAND_CAP, decayedDemand(row.demand, row.demand_at, now) + weight);
    const stale = options.freshWithin !== undefined && (row.profile_fetched_at === null || now - row.profile_fetched_at > options.freshWithin);
    return db.prepare("UPDATE creator_social_accounts SET demand=?, demand_at=?, demand_until=?, next_due_at=? WHERE user_id=? AND platform=?")
      .bind(score, now, demandUntil(score, now), stale ? Math.min(row.next_due_at, now) : row.next_due_at, userId, row.platform);
  }));
}

/** Safe for page renders: demand bookkeeping must never break the page. */
export async function noteSocialDemand(db: D1Database, userId: string, weight: number, options?: { now?: number; freshWithin?: number }) {
  await recordSocialDemand(db, userId, weight, options).catch(error => console.error("Social demand update failed", error));
}

export interface PublicSocialStats {
  platform: SocialPlatform; handle: string; followers: number | null; postCount: number | null;
  topPosts: SocialPost[]; updatedAt: number;
}

/**
 * Stats for the accounts the given profile links to. Rows for a different handle (the creator changed the link
 * since this profile snapshot) are left out, so a snapshot never shows another account's numbers.
 */
export async function getSocialStats(db: D1Database, userId: string, profile: Pick<CreatorProfile, SocialPlatform>): Promise<PublicSocialStats[]> {
  const rows = (await db.prepare("SELECT * FROM creator_social_accounts WHERE user_id=? AND profile_fetched_at IS NOT NULL AND status='ok'").bind(userId).all<SocialAccount>()).results;
  return rows.filter(row => socialHandle(row.platform, profile[row.platform]) === row.handle).map(row => ({
    platform: row.platform, handle: row.handle, followers: row.followers, postCount: row.post_count, updatedAt: row.profile_fetched_at!,
    topPosts: (row.posts_json ? JSON.parse(row.posts_json) as SocialPost[] : []).filter(post => post.views !== null)
      .sort((a, b) => b.views! - a.views!).slice(0, 3),
  }));
}

/** Gives every profile saved before social stats existed its account rows, a batch per run. */
export async function backfillSocialAccounts(db: D1Database, now = Date.now(), limit = 100) {
  const rows = (await db.prepare("SELECT user_id, profile_json FROM board_creator_profiles WHERE social_synced_at IS NULL LIMIT ?").bind(limit)
    .all<{ user_id: string; profile_json: string }>()).results;
  for (const row of rows) {
    try { await syncSocialAccounts(db, row.user_id, JSON.parse(row.profile_json), now, 0); }
    catch (error) {
      console.error("Social backfill failed", row.user_id, error);
      await db.prepare("UPDATE board_creator_profiles SET social_synced_at=? WHERE user_id=?").bind(now, row.user_id).run();
    }
  }
  return rows.length;
}

export interface RefreshRunResult { refreshed: number; changed: number; failed: number; credits: number; stoppedBy?: string }

/** One scheduled run: refresh the most valuable due accounts within today's credit budget. */
export async function runSocialRefresh(db: D1Database, providers: SocialProvider[], options: { now?: number; dailyCredits?: number } = {}): Promise<RefreshRunResult> {
  const now = options.now ?? Date.now();
  const dailyCredits = options.dailyCredits ?? DEFAULT_DAILY_CREDITS;
  const result: RefreshRunResult = { refreshed: 0, changed: 0, failed: 0, credits: 0 };
  const byPlatform = new Map(providers.map(provider => [provider.platform, provider]));
  if (!byPlatform.size) return result;
  const dayStart = now - (now % DAY);
  const spentToday = (await db.prepare("SELECT COALESCE(SUM(credits), 0) AS spent FROM creator_social_refresh_log WHERE at>=?").bind(dayStart).first<{ spent: number }>())?.spent ?? 0;
  // Spread the day's credits over the runs, with room for bursts after busy moments; the daily cap is firm.
  let available = Math.min(dailyCredits - spentToday, Math.max(5, Math.ceil(dailyCredits / RUNS_PER_DAY) * 3));
  const platforms = [...byPlatform.keys()];
  const due = (await db.prepare(`SELECT * FROM creator_social_accounts WHERE status='ok' AND next_due_at<=? AND demand_until>?
    AND platform IN (${platforms.map(() => "?").join(",")}) ORDER BY next_due_at LIMIT 500`).bind(now, now, ...platforms).all<SocialAccount>()).results;
  due.sort((a, b) => refreshPriority(b, now) - refreshPriority(a, now));
  for (const account of due) {
    if (result.refreshed + result.failed >= MAX_REFRESHES_PER_RUN) break;
    const provider = byPlatform.get(account.platform)!;
    if (provider.profileCost + provider.postsCost > available) {
      if (provider.profileCost > 0) { result.stoppedBy ??= "budget"; continue; }
    }
    const claimed = await db.prepare("UPDATE creator_social_accounts SET next_due_at=? WHERE user_id=? AND platform=? AND next_due_at=?")
      .bind(now + CLAIM_MS, account.user_id, account.platform, account.next_due_at).run();
    if (!claimed.meta.changes) continue;
    const outcome = await refreshAccount(db, provider, account, now);
    result.credits += outcome.credits; available -= outcome.credits;
    if (outcome.fatal) { result.failed++; result.stoppedBy = outcome.fatal; break; }
    if (outcome.ok) { result.refreshed++; if (outcome.changed) result.changed++; } else result.failed++;
  }
  return result;
}

async function refreshAccount(db: D1Database, provider: SocialProvider, account: SocialAccount, now: number) {
  let credits = 0;
  const log = (outcome: "changed" | "unchanged" | "not_found" | "error", detail?: string) =>
    db.prepare("INSERT INTO creator_social_refresh_log (user_id, platform, at, credits, outcome, detail) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(account.user_id, account.platform, now, credits, outcome, detail?.slice(0, 300) ?? null);
  try {
    const profile = await provider.fetchProfile(account.handle);
    credits += profile.credits;
    // An empty list from the profile call (e.g. a trimmed answer) is not trusted when the account has posts.
    let posts = profile.posts?.length || profile.postCount === 0 ? profile.posts : undefined;
    const demand = decayedDemand(account.demand, account.demand_at, now);
    const postsStale = account.posts_fetched_at === null || now - account.posts_fetched_at > postsMaxAge(demand);
    const newPost = account.post_count !== null && profile.postCount !== null && profile.postCount !== account.post_count;
    if (!posts && (postsStale || newPost)) {
      const fetched = await provider.fetchPosts(account.handle, profile.postsRef);
      credits += fetched.credits;
      posts = fetched.posts;
    }
    const changed = foundNewData(account, { followers: profile.followers, postCount: profile.postCount, posts });
    const ttl = account.profile_fetched_at === null ? account.ttl_ms : nextTtl(account.ttl_ms, changed);
    await db.batch([
      db.prepare(`UPDATE creator_social_accounts SET followers=?, post_count=?, posts_json=COALESCE(?, posts_json), profile_fetched_at=?,
        posts_fetched_at=?, ttl_ms=?, next_due_at=?, fail_count=0, last_error=NULL WHERE user_id=? AND platform=? AND handle=?`)
        .bind(profile.followers, profile.postCount, posts ? JSON.stringify(posts) : null, now, posts ? now : account.posts_fetched_at,
          ttl, now + ttl, account.user_id, account.platform, account.handle),
      log(changed ? "changed" : "unchanged"),
    ]);
    return { ok: true, changed, credits };
  } catch (error) {
    const failure = error instanceof SocialFetchError ? error : new SocialFetchError("transient", error instanceof Error ? error.message : String(error));
    credits += failure.credits;
    if (failure.kind === "fatal") {
      // The provider is unusable, not this account: give the claim back and stop the run.
      await db.batch([
        db.prepare("UPDATE creator_social_accounts SET next_due_at=? WHERE user_id=? AND platform=?").bind(account.next_due_at, account.user_id, account.platform),
        log("error", failure.message),
      ]);
      return { ok: false, changed: false, credits, fatal: failure.message };
    }
    // Missing or private accounts back off by weeks and are dropped after three misses; other errors by hours.
    const fails = account.fail_count + 1;
    const notFound = failure.kind === "not_found";
    const delay = notFound ? 7 * DAY * fails : Math.min(MAX_TTL, HOUR * 2 ** fails);
    const broken = notFound ? fails >= 3 : fails >= 8;
    await db.batch([
      db.prepare("UPDATE creator_social_accounts SET fail_count=?, status=?, last_error=?, next_due_at=? WHERE user_id=? AND platform=? AND handle=?")
        .bind(fails, broken ? "broken" : "ok", failure.message.slice(0, 300), now + delay, account.user_id, account.platform, account.handle),
      log(notFound ? "not_found" : "error", failure.message),
    ]);
    return { ok: false, changed: false, credits };
  }
}

/** Cost and hit rate since `since`: the numbers to watch when tuning the refresh. */
export async function socialRefreshReport(db: D1Database, since: number) {
  const rows = (await db.prepare("SELECT platform, outcome, COUNT(*) AS runs, SUM(credits) AS credits FROM creator_social_refresh_log WHERE at>=? GROUP BY platform, outcome")
    .bind(since).all<{ platform: string; outcome: string; runs: number; credits: number }>()).results;
  const refreshes = rows.filter(row => row.outcome === "changed" || row.outcome === "unchanged").reduce((total, row) => total + row.runs, 0);
  const changed = rows.filter(row => row.outcome === "changed").reduce((total, row) => total + row.runs, 0);
  return { rows, credits: rows.reduce((total, row) => total + row.credits, 0), refreshes, changeHitRate: refreshes ? changed / refreshes : null };
}
