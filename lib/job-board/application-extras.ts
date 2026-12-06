import type { D1Database } from "@/cloudflare-env";
import type { ApplicationEmailExtras } from "./application-email";
import { verifiedCounts } from "./collabs";
import { publicPortfolio } from "./portfolio";

/** Verified count and up to three featured videos for an application email. Unavailable means the email leaves them out. */
export async function applicationExtras(db: D1Database, userId: string): Promise<ApplicationEmailExtras | undefined> {
  try {
    const [counts, portfolio] = await Promise.all([verifiedCounts(db, [userId]), publicPortfolio(db, userId)]);
    const featured = portfolio.filter(item => item.featured).slice(0, 3).map(item => ({
      title: item.title, platform: item.platformLabel === "Plays here" ? "on ugc.community" : item.platformLabel,
      url: item.url ?? "",
    }));
    return { verified: counts.get(userId) ?? 0, featured: featured.filter(item => item.url) };
  } catch (error) {
    console.error("Application extras unavailable", error);
    return undefined;
  }
}
