import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { compensationSummary } from "./presentation";
import { VISIBLE, visibleBindings } from "./search";
import { parseTags, TAG_INFO } from "./tags";

// Posts newly published listings to the board's social channels. Each channel is on only when its secrets are set
// (see SOCIAL_SECRETS). The cron posts each listing once per channel, within POST_WINDOW_DAYS of publication, and
// retries a failed post up to MAX_ATTEMPTS times. Results are kept in board_social_posts.

export const SOCIAL_SECRETS = {
  discord: ["DISCORD_JOBS_WEBHOOK_URL"],
  telegram: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID"],
  bluesky: ["BLUESKY_HANDLE", "BLUESKY_APP_PASSWORD"],
  x: ["X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_TOKEN_SECRET"],
} as const;
export type Channel = keyof typeof SOCIAL_SECRETS;
export type SocialEnv = Partial<Record<(typeof SOCIAL_SECRETS)[Channel][number], string>>;
const SITE = "https://ugc.community";
const POST_WINDOW_DAYS = 3, MAX_ATTEMPTS = 3;

export function enabledChannels(env: SocialEnv): Channel[] {
  return (Object.keys(SOCIAL_SECRETS) as Channel[]).filter(channel => SOCIAL_SECRETS[channel].every(name => Boolean(env[name])));
}

type SocialJob = Pick<BoardJob, "id" | "title" | "company" | "compensation_text" | "compensation_type" | "tags">;
export const jobUrl = (job: Pick<BoardJob, "id">, channel: Channel) => `${SITE}/jobs/${encodeURIComponent(job.id)}?utm_source=${channel}&utm_medium=social`;

/** The post text, without the link. Kept short enough for X with a link. */
export function postText(job: SocialJob) {
  const pay = compensationSummary(job.compensation_text, job.compensation_type);
  const hashtags = parseTags(job.tags).filter(tag => TAG_INFO[tag].group !== "reach").slice(0, 3)
    .map(tag => `#${TAG_INFO[tag].label.split(/[ &]/)[0].replace(/[^A-Za-z0-9]/g, "")}`);
  const headline = `New UGC job: ${job.title} at ${job.company}`.replace(/\s+/g, " ");
  const text = [headline.length > 150 ? `${headline.slice(0, 149)}…` : headline, `Pay: ${pay.length > 60 ? `${pay.slice(0, 59)}…` : pay}`, [...hashtags, "#UGC"].join(" ")].join("\n");
  return text;
}

type Fetch = typeof fetch;
async function ok<T>(response: Response, channel: Channel): Promise<T> {
  const body = await response.text();
  if (!response.ok) throw new Error(`${channel} ${response.status}: ${body.slice(0, 200)}`);
  try { return JSON.parse(body) as T; } catch { return {} as T; }
}

async function postDiscord(env: SocialEnv, job: SocialJob, fetcher: Fetch) {
  const url = new URL(env.DISCORD_JOBS_WEBHOOK_URL!);
  url.searchParams.set("wait", "true");
  const result = await ok<{ id?: string }>(await fetcher(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: `${postText(job)}\n${jobUrl(job, "discord")}`, allowed_mentions: { parse: [] } }) }), "discord");
  return result.id || "";
}

async function postTelegram(env: SocialEnv, job: SocialJob, fetcher: Fetch) {
  const result = await ok<{ result?: { message_id?: number } }>(await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHANNEL_ID, text: `${postText(job)}\n${jobUrl(job, "telegram")}` }) }), "telegram");
  return String(result.result?.message_id ?? "");
}

async function postBluesky(env: SocialEnv, job: SocialJob, fetcher: Fetch) {
  const service = "https://bsky.social/xrpc";
  const session = await ok<{ accessJwt: string; did: string }>(await fetcher(`${service}/com.atproto.server.createSession`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD }) }), "bluesky");
  const link = jobUrl(job, "bluesky"), text = `${postText(job)}\n${link}`;
  // Bluesky links need a facet with UTF-8 byte offsets.
  const bytes = new TextEncoder();
  const start = bytes.encode(text.slice(0, text.lastIndexOf(link))).length;
  const record = {
    $type: "app.bsky.feed.post", text, createdAt: new Date().toISOString(), langs: ["en"],
    facets: [{ index: { byteStart: start, byteEnd: start + bytes.encode(link).length }, features: [{ $type: "app.bsky.richtext.facet#link", uri: link }] }],
  };
  const result = await ok<{ uri?: string }>(await fetcher(`${service}/com.atproto.repo.createRecord`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessJwt}` },
    body: JSON.stringify({ repo: session.did, collection: "app.bsky.feed.post", record }) }), "bluesky");
  return result.uri || "";
}

const percent = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
/** An OAuth 1.0a Authorization header (HMAC-SHA1). The JSON body isn't part of the signature. */
export async function oauth1Header(method: string, url: string, keys: { consumerKey: string; consumerSecret: string; token: string; tokenSecret: string }, nonce = crypto.randomUUID().replace(/-/g, ""), timestamp = Math.floor(Date.now() / 1000)) {
  const params: Record<string, string> = {
    oauth_consumer_key: keys.consumerKey, oauth_nonce: nonce, oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(timestamp), oauth_token: keys.token, oauth_version: "1.0",
  };
  const parameterString = Object.keys(params).sort().map(key => `${percent(key)}=${percent(params[key])}`).join("&");
  const base = [method.toUpperCase(), percent(url), percent(parameterString)].join("&");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${percent(keys.consumerSecret)}&${percent(keys.tokenSecret)}`), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(base)))));
  return `OAuth ${Object.entries({ ...params, oauth_signature: signature }).map(([name, value]) => `${percent(name)}="${percent(value)}"`).join(", ")}`;
}

async function postX(env: SocialEnv, job: SocialJob, fetcher: Fetch) {
  const url = "https://api.x.com/2/tweets";
  const authorization = await oauth1Header("POST", url, { consumerKey: env.X_API_KEY!, consumerSecret: env.X_API_SECRET!, token: env.X_ACCESS_TOKEN!, tokenSecret: env.X_ACCESS_TOKEN_SECRET! });
  const result = await ok<{ data?: { id?: string } }>(await fetcher(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: authorization },
    body: JSON.stringify({ text: `${postText(job)}\n${jobUrl(job, "x")}` }) }), "x");
  return result.data?.id || "";
}

const POSTERS: Record<Channel, (env: SocialEnv, job: SocialJob, fetcher: Fetch) => Promise<string>> = { discord: postDiscord, telegram: postTelegram, bluesky: postBluesky, x: postX };

/** Posts listings published in the last few days that a channel hasn't carried yet. Run from the cron. */
export async function postNewListings(db: D1Database, env: SocialEnv, now = new Date().toISOString(), fetcher: Fetch = fetch, limit = 10) {
  const channels = enabledChannels(env);
  if (!channels.length) return { posted: 0, failed: 0 };
  const since = new Date(Date.parse(now) - POST_WINDOW_DAYS * 86400_000).toISOString();
  let posted = 0, failed = 0;
  for (const channel of channels) {
    const jobs = await db.prepare(`SELECT id, title, company, compensation_text, compensation_type,
        (SELECT group_concat(tag) FROM board_job_tags t WHERE t.job_id=board_jobs.id) AS tags
      FROM board_jobs WHERE ${VISIBLE} AND published_at>=?
        AND NOT EXISTS (SELECT 1 FROM board_social_posts p WHERE p.job_id=board_jobs.id AND p.channel=? AND (p.posted_at IS NOT NULL OR p.attempts>=?))
      ORDER BY published_at LIMIT ?`).bind(...visibleBindings(now), since, channel, MAX_ATTEMPTS, limit).all<SocialJob>();
    for (const job of jobs.results) {
      try {
        const id = await POSTERS[channel](env, job, fetcher);
        await db.prepare(`INSERT INTO board_social_posts (job_id, channel, posted_at, external_id, attempts, updated_at) VALUES (?, ?, ?, ?, 1, ?)
          ON CONFLICT(job_id, channel) DO UPDATE SET posted_at=excluded.posted_at, external_id=excluded.external_id, attempts=attempts+1, last_error=NULL, updated_at=excluded.updated_at`)
          .bind(job.id, channel, now, id, now).run();
        posted++;
      } catch (error) {
        // Never store or log secrets: errors carry the channel, status and response body, and any secret is masked.
        let message = error instanceof Error ? error.message : "unknown";
        for (const name of SOCIAL_SECRETS[channel]) {
          const value = env[name];
          if (!value || value.length < 4) continue;
          // A webhook URL's token is its path: mask the long path segments on their own too.
          let parts = [value];
          try { parts = [value, ...new URL(value).pathname.split("/").filter(part => part.length >= 8)]; } catch { /* not a URL */ }
          for (const part of parts) message = message.split(part).join("***");
        }
        message = message.slice(0, 300);
        console.error("Social post failed", channel, message);
        await db.prepare(`INSERT INTO board_social_posts (job_id, channel, attempts, last_error, updated_at) VALUES (?, ?, 1, ?, ?)
          ON CONFLICT(job_id, channel) DO UPDATE SET attempts=attempts+1, last_error=excluded.last_error, updated_at=excluded.updated_at`)
          .bind(job.id, channel, message, now).run();
        failed++;
      }
    }
  }
  return { posted, failed };
}
