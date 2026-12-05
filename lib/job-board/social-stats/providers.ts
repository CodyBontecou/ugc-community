import type { SocialPlatform } from "./handles";

/** A recent post, normalized across platforms. Thumbnails are left out: Instagram and TikTok CDN links expire. */
export interface SocialPost {
  id: string;
  url: string;
  publishedAt: number;
  views: number | null;
  likes: number | null;
  comments: number | null;
  caption: string;
}

export interface ProfileResult {
  followers: number | null;
  postCount: number | null;
  /** Present when the profile call already returns recent posts (Instagram), so no posts call is needed. */
  posts?: SocialPost[];
  /** Provider data the posts call needs, e.g. a YouTube uploads playlist. */
  postsRef?: string;
  credits: number;
}

export interface SocialProvider {
  platform: SocialPlatform;
  /** Typical credits for one profile call, used to stay inside the budget before spending. */
  profileCost: number;
  postsCost: number;
  fetchProfile(handle: string): Promise<ProfileResult>;
  fetchPosts(handle: string, ref?: string): Promise<{ posts: SocialPost[]; credits: number }>;
}

/**
 * not_found: the account is gone, private or restricted, so stop refreshing it until the handle changes.
 * transient: try this account again later. fatal: the provider is unusable (bad key, no credits), stop the run.
 */
export class SocialFetchError extends Error {
  constructor(public kind: "not_found" | "transient" | "fatal", message: string, public credits = 0) { super(message); }
}

type Fetch = typeof fetch;
const MAX_POSTS = 12;
const num = (value: unknown) => {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
};
const text = (value: unknown, max = 140) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
const asArray = (value: unknown) => Array.isArray(value) ? value as Record<string, unknown>[] : [];
const get = (value: unknown, path: string): unknown => path.split(".").reduce<unknown>((at, key) => at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined, value);

async function getJson(fetcher: Fetch, url: string, init: RequestInit, label: string) {
  let response: Response;
  try { response = await fetcher(url, { ...init, signal: AbortSignal.timeout(20_000) }); }
  catch (error) { throw new SocialFetchError("transient", `${label}: ${error instanceof Error ? error.message : "request failed"}`); }
  if (response.status === 401 || response.status === 402) throw new SocialFetchError("fatal", `${label}: HTTP ${response.status}`);
  if (response.status === 403 || response.status === 404) throw new SocialFetchError("not_found", `${label}: HTTP ${response.status}`);
  if (!response.ok) throw new SocialFetchError("transient", `${label}: HTTP ${response.status}`);
  return await response.json() as Record<string, unknown>;
}

/** ScrapeCreators (https://docs.scrapecreators.com). Cached answers under a day old cost no credits. */
export function scrapeCreatorsProviders(apiKey: string, fetcher: Fetch = fetch): SocialProvider[] {
  const call = async (path: string, params: Record<string, string>) => {
    const url = `https://api.scrapecreators.com${path}?${new URLSearchParams({ ...params, cache_max_age: "1d" })}`;
    const body = await getJson(fetcher, url, { headers: { "x-api-key": apiKey } }, `ScrapeCreators ${path}`);
    return { body, credits: num(body.credits_charged) ?? 1 };
  };
  const instagram: SocialProvider = {
    platform: "instagram", profileCost: 1, postsCost: 1,
    async fetchProfile(handle) {
      const { body, credits } = await call("/v1/instagram/profile", { handle });
      const user = get(body, "data.user");
      // Older responses answer 200 with errorStatus 404 for private, restricted or missing accounts.
      if (!user || num(get(body, "data.errorStatus") ?? body.errorStatus) === 404) throw new SocialFetchError("not_found", "Instagram profile unavailable", credits);
      if (get(user, "is_private") === true) throw new SocialFetchError("not_found", "Instagram profile is private", credits);
      const media = get(user, "edge_owner_to_timeline_media");
      return {
        followers: num(get(user, "edge_followed_by.count")),
        postCount: num(get(media, "count")),
        posts: asArray(get(media, "edges")).map(edge => instagramPost(edge.node)).filter(post => post !== null).slice(0, MAX_POSTS),
        credits,
      };
    },
    async fetchPosts(handle) {
      const { body, credits } = await call("/v2/instagram/user/posts", { handle });
      return { posts: asArray(body.items).map(instagramPost).filter(post => post !== null).slice(0, MAX_POSTS), credits };
    },
  };
  const tiktok: SocialProvider = {
    platform: "tiktok", profileCost: 1, postsCost: 1,
    async fetchProfile(handle) {
      const { body, credits } = await call("/v1/tiktok/profile", { handle });
      if (!body.user || !body.stats) throw new SocialFetchError("not_found", "TikTok profile unavailable", credits);
      if (get(body, "user.privateAccount") === true) throw new SocialFetchError("not_found", "TikTok profile is private", credits);
      return { followers: num(get(body, "stats.followerCount")), postCount: num(get(body, "stats.videoCount")), credits };
    },
    async fetchPosts(handle) {
      const { body, credits } = await call("/v3/tiktok/profile/videos", { handle, sort_by: "latest" });
      const posts = asArray(body.aweme_list).map(item => {
        const id = text(item.aweme_id, 40), time = num(item.create_time);
        if (!id || time === null) return null;
        const author = text(get(item, "author.unique_id"), 40) || handle;
        return {
          id, url: `https://www.tiktok.com/@${encodeURIComponent(author)}/video/${encodeURIComponent(id)}`, publishedAt: time * 1000,
          views: num(get(item, "statistics.play_count")), likes: num(get(item, "statistics.digg_count")), comments: num(get(item, "statistics.comment_count")),
          caption: text(item.desc),
        } satisfies SocialPost;
      }).filter(post => post !== null);
      return { posts: posts.slice(0, MAX_POSTS), credits };
    },
  };
  return [instagram, tiktok];
}

/** One Instagram post from either the profile's edges (GraphQL shape) or the user posts endpoint (items shape). */
function instagramPost(node: unknown): SocialPost | null {
  if (!node || typeof node !== "object") return null;
  const id = text(get(node, "shortcode") ?? get(node, "code"), 40);
  const time = num(get(node, "taken_at_timestamp") ?? get(node, "taken_at"));
  if (!id || time === null) return null;
  return {
    id, url: `https://www.instagram.com/p/${encodeURIComponent(id)}/`, publishedAt: time * 1000,
    views: num(get(node, "video_view_count") ?? get(node, "video_play_count") ?? get(node, "play_count") ?? get(node, "ig_play_count")),
    likes: num(get(node, "edge_liked_by.count") ?? get(node, "edge_media_preview_like.count") ?? get(node, "like_count")),
    comments: num(get(node, "edge_media_to_comment.count") ?? get(node, "comment_count")),
    caption: text(get(node, "edge_media_to_caption.edges.0.node.text") ?? get(node, "caption.text")),
  };
}

/** YouTube Data API v3. Free: each call costs 1 unit of the 10,000 daily quota, and no credits. */
export function youtubeProvider(apiKey: string, fetcher: Fetch = fetch): SocialProvider {
  const call = (path: string, params: Record<string, string>) =>
    getJson(fetcher, `https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: apiKey })}`, {}, `YouTube ${path}`);
  return {
    platform: "youtube", profileCost: 0, postsCost: 0,
    async fetchProfile(handle) {
      const lookup: Record<string, string> = handle.startsWith("@") ? { forHandle: handle } : handle.startsWith("user:") ? { forUsername: handle.slice(5) } : { id: handle };
      const channel = asArray((await call("channels", { part: "statistics,contentDetails", ...lookup })).items)[0];
      if (!channel) throw new SocialFetchError("not_found", "YouTube channel not found");
      return {
        followers: get(channel, "statistics.hiddenSubscriberCount") === true ? null : num(get(channel, "statistics.subscriberCount")),
        postCount: num(get(channel, "statistics.videoCount")),
        postsRef: text(get(channel, "contentDetails.relatedPlaylists.uploads"), 60) || undefined,
        credits: 0,
      };
    },
    async fetchPosts(_handle, uploads) {
      if (!uploads) return { posts: [], credits: 0 };
      const ids = asArray((await call("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: String(MAX_POSTS) })).items)
        .map(item => text(get(item, "contentDetails.videoId"), 20)).filter(Boolean);
      if (!ids.length) return { posts: [], credits: 0 };
      const videos = asArray((await call("videos", { part: "statistics,snippet", id: ids.join(",") })).items);
      const posts = videos.map(video => {
        const id = text(video.id, 20), time = Date.parse(String(get(video, "snippet.publishedAt")));
        if (!id || !Number.isFinite(time)) return null;
        return {
          id, url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, publishedAt: time,
          views: num(get(video, "statistics.viewCount")), likes: num(get(video, "statistics.likeCount")), comments: num(get(video, "statistics.commentCount")),
          caption: text(get(video, "snippet.title")),
        } satisfies SocialPost;
      }).filter(post => post !== null);
      return { posts, credits: 0 };
    },
  };
}

/** The providers that have keys configured. */
export function configuredProviders(env: { SCRAPECREATORS_API_KEY?: string; YOUTUBE_API_KEY?: string }, fetcher: Fetch = fetch) {
  return [
    ...(env.SCRAPECREATORS_API_KEY ? scrapeCreatorsProviders(env.SCRAPECREATORS_API_KEY, fetcher) : []),
    ...(env.YOUTUBE_API_KEY ? [youtubeProvider(env.YOUTUBE_API_KEY, fetcher)] : []),
  ];
}
