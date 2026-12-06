import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { publicRenderState } from "@/lib/performance/public-page-cache";

export async function boardBindings() {
  const { env } = await getCloudflareContext({ async: true });
  if (!env.JOB_BOARD) throw new Error("Job board bindings unavailable");
  return { JOB_BOARD: env.JOB_BOARD };
}

/** R2 bucket for creator space images (lib/job-board/space-media.ts). */
export async function spaceMediaBucket() {
  const { env } = await getCloudflareContext({ async: true });
  if (!env.CREATOR_MEDIA) throw new Error("Creator media bucket unavailable");
  return env.CREATOR_MEDIA;
}

export async function markPublicFeedReady(validUntil: number) {
  const { env } = await getCloudflareContext({ async: true });
  const state = publicRenderState(env);
  if (state) { state.ready = true; state.validUntil = validUntil; }
}
