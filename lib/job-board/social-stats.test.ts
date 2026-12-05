import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile } from "./profiles";
import { socialHandle } from "./social-stats/handles";
import { SocialFetchError, scrapeCreatorsProviders, youtubeProvider, type SocialPost, type SocialProvider } from "./social-stats/providers";
import {
  DEMAND, MAX_TTL, MIN_TTL, backfillSocialAccounts, foundNewData, getSocialStats, nextTtl, recordSocialDemand, refreshPriority,
  runSocialRefresh, socialRefreshReport, syncSocialAccounts, type SocialAccount,
} from "./social-stats/refresh";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 12);
const profile = { name: "Jamie", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "", portfolio: "",
  instagram: "https://www.instagram.com/Jamie.Makes/", tiktok: "https://www.tiktok.com/@jamie_makes?lang=en", youtube: "" };
const post = (id: string, views: number): SocialPost => ({ id, url: `https://example.com/${id}`, publishedAt: T0, views, likes: 1, comments: 0, caption: id });
const account = (userId: string, platform = "instagram") => db.prepare("SELECT * FROM creator_social_accounts WHERE user_id=? AND platform=?").bind(userId, platform).first<SocialAccount>();

/** A scripted provider that counts calls; `state` is what the account looks like right now. */
function fakeProvider(platform: SocialProvider["platform"], state: { followers: number; postCount: number; posts: SocialPost[]; error?: SocialFetchError }, inlinePosts = false) {
  const calls = { profile: 0, posts: 0 };
  const provider: SocialProvider = {
    platform, profileCost: 1, postsCost: inlinePosts ? 0 : 1,
    async fetchProfile() {
      calls.profile++;
      if (state.error) throw state.error;
      return { followers: state.followers, postCount: state.postCount, credits: 1, ...(inlinePosts ? { posts: state.posts } : {}) };
    },
    async fetchPosts() { calls.posts++; return { posts: state.posts, credits: 1 }; },
  };
  return { provider, calls };
}
async function clear() { await db.batch([db.prepare("DELETE FROM creator_social_accounts"), db.prepare("DELETE FROM creator_social_refresh_log")]); }

test("profile links become normalized handles; anything else is ignored", () => {
  assert.equal(socialHandle("instagram", "https://instagram.com/Jamie.Makes?igsh=1"), "jamie.makes");
  assert.equal(socialHandle("instagram", "https://www.instagram.com/p/C0deX/"), null);
  assert.equal(socialHandle("instagram", "https://evil.example/jamie"), null);
  assert.equal(socialHandle("tiktok", "https://m.tiktok.com/@Jamie_Makes/video/123"), "jamie_makes");
  assert.equal(socialHandle("tiktok", "https://www.tiktok.com/jamie"), null);
  assert.equal(socialHandle("youtube", "https://youtube.com/@JamieMakes/shorts"), "@jamiemakes");
  assert.equal(socialHandle("youtube", "https://www.youtube.com/channel/UC1234567890123456789012"), "UC1234567890123456789012");
  assert.equal(socialHandle("youtube", "https://www.youtube.com/user/jamiemakes"), "user:jamiemakes");
  assert.equal(socialHandle("youtube", "https://www.youtube.com/watch?v=abc"), null);
  assert.equal(socialHandle("youtube", ""), null);
});

test("intervals adapt to change and priority favours demand and staleness", () => {
  assert.equal(nextTtl(4 * DAY, true), 2 * DAY);
  assert.equal(nextTtl(MIN_TTL, true), MIN_TTL);
  assert.equal(nextTtl(20 * DAY, false), MAX_TTL);
  const base = { profile_fetched_at: T0 - 2 * DAY, ttl_ms: DAY, demand_at: T0 };
  assert.ok(refreshPriority({ ...base, demand: 5 }, T0) > refreshPriority({ ...base, demand: 1 }, T0));
  assert.ok(refreshPriority({ ...base, demand: 1 }, T0) > refreshPriority({ ...base, demand: 1, profile_fetched_at: T0 - DAY / 2 }, T0));
  assert.ok(refreshPriority({ ...base, demand: 0.3, profile_fetched_at: null }, T0) > refreshPriority({ ...base, demand: 20 }, T0));
  const before = { followers: 1000, post_count: 10, posts_json: JSON.stringify([post("a", 1000)]) };
  assert.equal(foundNewData(before, { followers: 1010, postCount: 10, posts: [post("a", 1050)] }), false);
  assert.equal(foundNewData(before, { followers: 1030, postCount: 10 }), true);
  assert.equal(foundNewData(before, { followers: 1000, postCount: 11 }), true);
  assert.equal(foundNewData(before, { followers: 1000, postCount: 10, posts: [post("a", 1200)] }), true);
});

test("saving a profile syncs its accounts; a changed handle starts fresh and a removed link drops its row", async () => {
  await clear();
  await saveCreatorProfile(db, "sync-user", profile);
  assert.equal((await account("sync-user"))?.handle, "jamie.makes");
  assert.equal((await account("sync-user", "tiktok"))?.handle, "jamie_makes");
  await db.prepare("UPDATE creator_social_accounts SET followers=500, profile_fetched_at=?, ttl_ms=? WHERE user_id='sync-user'").bind(T0, 8 * DAY).run();
  await saveCreatorProfile(db, "sync-user", { ...profile, instagram: "https://instagram.com/jamie.new", tiktok: "" });
  const renamed = await account("sync-user");
  assert.equal(renamed?.handle, "jamie.new");
  assert.equal(renamed?.followers, null);
  assert.equal(renamed?.ttl_ms, MIN_TTL);
  assert.equal(await account("sync-user", "tiktok"), null);
  // Saving again without changes keeps fetched data.
  await db.prepare("UPDATE creator_social_accounts SET followers=900 WHERE user_id='sync-user'").run();
  await saveCreatorProfile(db, "sync-user", { ...profile, instagram: "https://instagram.com/jamie.new", tiktok: "" });
  assert.equal((await account("sync-user"))?.followers, 900);
});

test("profiles saved before stats existed are backfilled as dormant accounts", async () => {
  await clear();
  await db.prepare("INSERT INTO board_creator_profiles (user_id, share_id, profile_json, updated_at) VALUES ('old-user', 'old-share', ?, '2026-01-01')").bind(JSON.stringify(profile)).run();
  assert.ok(await backfillSocialAccounts(db, T0) >= 1);
  const row = await account("old-user");
  assert.equal(row?.demand, 0);
  assert.equal(row?.demand_until, 0);
  assert.equal(await backfillSocialAccounts(db, T0), 0);
  // Nobody looked, so a run spends nothing on it.
  const { provider, calls } = fakeProvider("instagram", { followers: 1, postCount: 1, posts: [] });
  await runSocialRefresh(db, [provider], { now: T0 + DAY });
  assert.equal(calls.profile, 0);
  // A view revives it.
  await recordSocialDemand(db, "old-user", DEMAND.profileView, { now: T0 + DAY });
  await runSocialRefresh(db, [provider], { now: T0 + DAY });
  assert.equal(calls.profile, 1);
});

test("refreshes fetch posts only when they changed or are old, and the interval follows what refreshes find", async () => {
  await clear();
  await syncSocialAccounts(db, "busy", { ...profile, tiktok: "" }, T0, DEMAND.apply);
  const state = { followers: 1000, postCount: 10, posts: [post("a", 500)] };
  const { provider, calls } = fakeProvider("instagram", state);

  await runSocialRefresh(db, [provider], { now: T0 });
  assert.deepEqual(calls, { profile: 1, posts: 1 });
  let row = (await account("busy"))!;
  assert.equal(row.followers, 1000); assert.equal(row.next_due_at, T0 + DAY);

  // Not due yet: nothing is spent.
  await runSocialRefresh(db, [provider], { now: T0 + DAY / 2 });
  assert.equal(calls.profile, 1);

  // Due, nothing changed, posts are fresh enough: one profile call and the interval doubles.
  await runSocialRefresh(db, [provider], { now: T0 + DAY });
  assert.deepEqual(calls, { profile: 2, posts: 1 });
  row = (await account("busy"))!;
  assert.equal(row.ttl_ms, 2 * DAY);

  // A new post: the posts call runs and the interval halves.
  state.postCount = 11; state.posts = [post("b", 50), post("a", 600)];
  await runSocialRefresh(db, [provider], { now: T0 + 3 * DAY });
  assert.deepEqual(calls, { profile: 3, posts: 2 });
  row = (await account("busy"))!;
  assert.equal(row.ttl_ms, DAY);
  assert.equal(JSON.parse(row.posts_json!)[0].id, "b");

  const stats = await getSocialStats(db, "busy", profile);
  assert.equal(stats[0].topPosts[0].id, "a");
  // A snapshot that links a different account shows nothing for it.
  assert.deepEqual(await getSocialStats(db, "busy", { ...profile, instagram: "https://instagram.com/someone.else" }), []);

  const report = await socialRefreshReport(db, T0);
  // Three refreshes: profile + posts, profile only, profile + posts.
  assert.equal(report.refreshes, 3);
  assert.equal(report.credits, 5);
  assert.equal(report.changeHitRate, 1 / 3);
});

test("profile calls that include posts never pay for a posts call", async () => {
  await clear();
  await syncSocialAccounts(db, "inline", { ...profile, tiktok: "" }, T0);
  const { provider, calls } = fakeProvider("instagram", { followers: 10, postCount: 1, posts: [post("x", 5)] }, true);
  await runSocialRefresh(db, [provider], { now: T0 });
  assert.deepEqual(calls, { profile: 1, posts: 0 });
  assert.equal(JSON.parse((await account("inline"))!.posts_json!)[0].id, "x");
});

test("the daily credit budget is firm and the most demanded accounts go first", async () => {
  await clear();
  for (let i = 0; i < 6; i++) await syncSocialAccounts(db, `budget-${i}`, { ...profile, tiktok: "" }, T0, i + 1);
  const { provider, calls } = fakeProvider("instagram", { followers: 10, postCount: 1, posts: [] });
  const result = await runSocialRefresh(db, [provider], { now: T0, dailyCredits: 4 });
  assert.equal(result.credits, 4);
  assert.equal(result.stoppedBy, "budget");
  assert.equal(calls.profile, 2);
  assert.ok((await account("budget-5"))?.profile_fetched_at);
  assert.ok((await account("budget-4"))?.profile_fetched_at);
  assert.equal((await account("budget-0"))?.profile_fetched_at, null);
  // Same UTC day: nothing left.
  assert.equal((await runSocialRefresh(db, [provider], { now: T0 + 60_000, dailyCredits: 4 })).credits, 0);
});

test("missing accounts back off and are dropped; a bad key stops the run without blaming the account", async () => {
  await clear();
  await syncSocialAccounts(db, "gone", { ...profile, tiktok: "" }, T0, 20);
  const state = { followers: 0, postCount: 0, posts: [] as SocialPost[], error: new SocialFetchError("not_found", "HTTP 404") };
  const { provider } = fakeProvider("instagram", state);
  let now = T0;
  for (let i = 1; i <= 3; i++) {
    await runSocialRefresh(db, [provider], { now });
    const row = (await account("gone"))!;
    assert.equal(row.fail_count, i);
    now = row.next_due_at;
  }
  assert.equal((await account("gone"))?.status, "broken");

  await syncSocialAccounts(db, "key", { ...profile, instagram: "https://instagram.com/key.user", tiktok: "" }, T0, 5);
  await syncSocialAccounts(db, "key2", { ...profile, instagram: "https://instagram.com/key.user2", tiktok: "" }, T0, 5);
  state.error = new SocialFetchError("fatal", "HTTP 402");
  const result = await runSocialRefresh(db, [provider], { now: T0 });
  assert.equal(result.stoppedBy, "HTTP 402");
  assert.equal(result.failed, 1);
  for (const id of ["key", "key2"]) {
    const row = (await account(id))!;
    assert.equal(row.fail_count, 0); assert.equal(row.next_due_at, T0);
  }
});

test("applying makes day-old numbers due now", async () => {
  await clear();
  await syncSocialAccounts(db, "applicant", { ...profile, tiktok: "" }, T0);
  await db.prepare("UPDATE creator_social_accounts SET profile_fetched_at=?, next_due_at=? WHERE user_id='applicant'").bind(T0 - 2 * DAY, T0 + 10 * DAY).run();
  await recordSocialDemand(db, "applicant", DEMAND.apply, { now: T0, freshWithin: DAY });
  assert.equal((await account("applicant"))?.next_due_at, T0);
  await db.prepare("UPDATE creator_social_accounts SET profile_fetched_at=?, next_due_at=? WHERE user_id='applicant'").bind(T0 - DAY / 2, T0 + 10 * DAY).run();
  await recordSocialDemand(db, "applicant", DEMAND.apply, { now: T0, freshWithin: DAY });
  assert.equal((await account("applicant"))?.next_due_at, T0 + 10 * DAY);
});

/** Fake fetch answering by URL path. */
function fakeFetch(routes: Record<string, { status?: number; body: unknown }>) {
  const urls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input)); urls.push(String(input));
    const route = routes[url.pathname];
    if (!route) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  }) as typeof fetch;
  return { fetcher, urls };
}

test("ScrapeCreators answers are normalized, cached reads are requested, and errors are classified", async () => {
  const { fetcher, urls } = fakeFetch({
    "/v1/instagram/profile": { body: { success: true, credits_charged: 1, data: { user: { edge_followed_by: { count: 25116 }, edge_owner_to_timeline_media: { count: 71, edges: [
      { node: { shortcode: "ABC", taken_at_timestamp: 1750000000, is_video: true, video_view_count: 900, edge_liked_by: { count: 40 }, edge_media_to_comment: { count: 3 }, edge_media_to_caption: { edges: [{ node: { text: "Glow serum demo" } }] } } },
    ] } } } } },
    "/v1/tiktok/profile": { body: { credits_charged: 1, user: { uniqueId: "jamie_makes" }, stats: { followerCount: 4100, videoCount: 20 } } },
    "/v3/tiktok/profile/videos": { body: { credits_charged: 1, aweme_list: [{ aweme_id: "751", create_time: 1750214725, desc: "Unboxing", author: { unique_id: "jamie_makes" }, statistics: { play_count: 559925, digg_count: 10, comment_count: 2 } }] } },
  });
  const [instagram, tiktok] = scrapeCreatorsProviders("key", fetcher);
  const ig = await instagram.fetchProfile("jamie.makes");
  assert.equal(ig.followers, 25116); assert.equal(ig.postCount, 71);
  assert.deepEqual(ig.posts?.[0], { id: "ABC", url: "https://www.instagram.com/p/ABC/", publishedAt: 1750000000000, views: 900, likes: 40, comments: 3, caption: "Glow serum demo" });
  assert.match(urls[0], /cache_max_age=1d/);
  const tt = await tiktok.fetchProfile("jamie_makes");
  assert.equal(tt.followers, 4100); assert.equal(tt.posts, undefined);
  const videos = await tiktok.fetchPosts("jamie_makes");
  assert.equal(videos.posts[0].url, "https://www.tiktok.com/@jamie_makes/video/751");
  assert.equal(videos.posts[0].views, 559925);

  const errors = fakeFetch({ "/v1/instagram/profile": { status: 402, body: {} }, "/v1/tiktok/profile": { status: 500, body: {} } });
  const [igBroken, ttBroken] = scrapeCreatorsProviders("key", errors.fetcher);
  await assert.rejects(igBroken.fetchProfile("x"), (error: SocialFetchError) => error.kind === "fatal");
  await assert.rejects(ttBroken.fetchProfile("x"), (error: SocialFetchError) => error.kind === "transient");
  const legacy = fakeFetch({ "/v1/instagram/profile": { body: { credits_charged: 1, data: { errorStatus: 404 } } } });
  await assert.rejects(scrapeCreatorsProviders("key", legacy.fetcher)[0].fetchProfile("x"), (error: SocialFetchError) => error.kind === "not_found" && error.credits === 1);
});

test("YouTube channels resolve by handle and recent uploads carry their statistics", async () => {
  const { fetcher, urls } = fakeFetch({
    "/youtube/v3/channels": { body: { items: [{ statistics: { subscriberCount: "12000", videoCount: "30", hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: "UUabc" } } }] } },
    "/youtube/v3/playlistItems": { body: { items: [{ contentDetails: { videoId: "vid1" } }] } },
    "/youtube/v3/videos": { body: { items: [{ id: "vid1", snippet: { title: "Morning routine", publishedAt: "2026-11-20T10:00:00Z" }, statistics: { viewCount: "4500", likeCount: "200", commentCount: "12" } }] } },
  });
  const youtube = youtubeProvider("key", fetcher);
  const channel = await youtube.fetchProfile("@jamiemakes");
  assert.equal(channel.followers, 12000); assert.equal(channel.postsRef, "UUabc");
  assert.match(urls[0], /forHandle=%40jamiemakes/);
  const { posts } = await youtube.fetchPosts("@jamiemakes", channel.postsRef);
  assert.deepEqual(posts[0], { id: "vid1", url: "https://www.youtube.com/watch?v=vid1", publishedAt: Date.parse("2026-11-20T10:00:00Z"), views: 4500, likes: 200, comments: 12, caption: "Morning routine" });
  await assert.rejects(youtubeProvider("key", fakeFetch({ "/youtube/v3/channels": { body: { items: [] } } }).fetcher).fetchProfile("@nobody"),
    (error: SocialFetchError) => error.kind === "not_found");
});
