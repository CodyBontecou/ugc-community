/**
 * The few Cloudflare Stream calls portfolio uploads need, over the REST API. Uploads are switched off until the
 * STREAM_ACCOUNT_ID and STREAM_API_TOKEN secrets are set (docs/specs/phase-1-portfolio-and-verified-work.md, A1b).
 */

export interface StreamConfig { accountId: string; apiToken: string; fetcher?: typeof fetch }

export interface StreamVideo {
  uid: string;
  /** Stream's state: pendingupload, downloading, queued, inprogress, ready or error. */
  state: string;
  readyToStream: boolean;
  duration: number | null;
  errorReason: string | null;
}

export function streamConfig(env: Record<string, string | undefined> = process.env): StreamConfig | null {
  const accountId = env.STREAM_ACCOUNT_ID?.trim(), apiToken = env.STREAM_API_TOKEN?.trim();
  return accountId && apiToken ? { accountId, apiToken } : null;
}

export class StreamError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
  /** Stream refused for lack of storage (no plan, or the plan is full): no retry helps until minutes are added. */
  get outOfStorage() { return this.status === 413 || /storage (capacity|quota)/i.test(this.message); }
}

async function call<T>(config: StreamConfig, path: string, init: RequestInit = {}): Promise<T> {
  const response = await (config.fetcher ?? fetch)(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.accountId)}/stream${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.apiToken}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => null) as { success?: boolean; result?: T; errors?: { message?: string }[] } | null;
  if (!response.ok || !body?.success) throw new StreamError(`Stream ${path} failed: ${response.status} ${body?.errors?.[0]?.message ?? ""}`.trim(), response.status);
  return body.result as T;
}

/** A one-time URL the browser uploads the file to (a basic POST, up to 200 MB). Longer videos are refused by Stream. */
export async function createDirectUpload(config: StreamConfig, options: { maxDurationSeconds: number; creator: string; name: string }) {
  const result = await call<{ uid: string; uploadURL: string }>(config, "/direct_upload", {
    method: "POST",
    body: JSON.stringify({ maxDurationSeconds: options.maxDurationSeconds, creator: options.creator, meta: { name: options.name.slice(0, 200) }, requireSignedURLs: false }),
  });
  return { uid: result.uid, uploadURL: result.uploadURL };
}

export async function getStreamVideo(config: StreamConfig, uid: string): Promise<StreamVideo> {
  const result = await call<{ uid: string; readyToStream?: boolean; duration?: number; status?: { state?: string; errorReasonText?: string } }>(config, `/${encodeURIComponent(uid)}`);
  return {
    uid: result.uid,
    state: result.status?.state ?? "unknown",
    readyToStream: Boolean(result.readyToStream),
    duration: typeof result.duration === "number" && result.duration >= 0 ? result.duration : null,
    errorReason: result.status?.errorReasonText || null,
  };
}

export async function deleteStreamVideo(config: StreamConfig, uid: string) {
  const response = await (config.fetcher ?? fetch)(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.accountId)}/stream/${encodeURIComponent(uid)}`, {
    method: "DELETE", headers: { Authorization: `Bearer ${config.apiToken}` }, signal: AbortSignal.timeout(10_000),
  });
  // Already gone is fine.
  if (!response.ok && response.status !== 404) throw new StreamError(`Stream delete failed: ${response.status}`);
}
