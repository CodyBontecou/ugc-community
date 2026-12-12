import type { D1Database } from "@/cloudflare-env";
import type { ProfileCommunity } from "@/components/community/profile-sections";
import { publicCollabs } from "./collabs-public";
import { publicPortfolio } from "./portfolio-public";
import { visibleRates } from "./rates-shared";
import type { CreatorProfile } from "./profiles";

/**
 * Portfolio, verified work and rates for a profile page. Portfolio and verified work are always the creator's
 * current ones. Rates come from `profile`: the saved profile on public pages, the snapshot sent with an application.
 * Missing tables (before the migration runs) give an empty result rather than a broken page. Free of zod: the public
 * Worker renders profiles with it too (lib/public-site/creator-page.ts).
 */
export async function profileCommunity(db: D1Database, userId: string, profile: CreatorProfile, context: "public" | "application", appliedAt?: string): Promise<ProfileCommunity> {
  const [portfolio, collabs] = await Promise.all([
    publicPortfolio(db, userId).catch(error => { console.error("Portfolio unavailable", error); return []; }),
    publicCollabs(db, userId).catch(error => { console.error("Verified work unavailable", error); return []; }),
  ]);
  const rates = visibleRates(profile, context);
  return context === "application"
    ? { portfolio, collabs, rates, ratesHeading: "Rates sent with this application", ratesNote: `Starting prices in USD${appliedAt ? `, as of ${new Date(appliedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : ""}.` }
    : { portfolio, collabs, rates };
}
