import type { D1Database } from "@/cloudflare-env";
import { configuredProviders } from "./providers";
import { DEFAULT_DAILY_CREDITS, backfillSocialAccounts, runSocialRefresh } from "./refresh";

export interface SocialRefreshEnv {
  JOB_BOARD: D1Database;
  SCRAPECREATORS_API_KEY?: string;
  YOUTUBE_API_KEY?: string;
  /** Firm cap on ScrapeCreators credits per UTC day. */
  SOCIAL_DAILY_CREDITS?: string;
}

/** The 10-minute cron's social stats step. Does nothing until at least one provider key is set. */
export async function socialRefreshCron(env: SocialRefreshEnv, now = Date.now()) {
  const providers = configuredProviders(env);
  if (!providers.length) return null;
  await backfillSocialAccounts(env.JOB_BOARD, now);
  const daily = Number(env.SOCIAL_DAILY_CREDITS);
  const result = await runSocialRefresh(env.JOB_BOARD, providers, { now, dailyCredits: Number.isFinite(daily) && daily >= 0 ? daily : DEFAULT_DAILY_CREDITS });
  if (result.refreshed || result.failed) console.log("Social stats refresh", JSON.stringify(result));
  if (result.stoppedBy && result.stoppedBy !== "budget") console.error("Social stats refresh stopped", result.stoppedBy);
  return result;
}
