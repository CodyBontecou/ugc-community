import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { jevDecider, scoreListing, scoreReportedSpace } from "./decision-shadow";

/**
 * Scores a listing or reported space after the response is sent (waitUntil). Shadow only: it never delays or fails
 * the request, and does nothing until the OPENROUTER_API_KEY secret is set. Failed listing scores are retried by the
 * 10-minute cron.
 */
export async function shadowScore(type: "job" | "space", id: string) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return;
  try {
    const { env, ctx } = await getCloudflareContext({ async: true });
    const decider = jevDecider(apiKey);
    const run = type === "job" ? scoreListing(env.JOB_BOARD, id, decider) : scoreReportedSpace(env.JOB_BOARD, id, decider);
    ctx.waitUntil(run.catch(error => console.warn("Decision shadow score failed", error)));
  } catch (error) {
    console.warn("Decision shadow score could not start", error);
  }
}
