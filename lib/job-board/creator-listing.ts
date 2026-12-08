import type { D1Database } from "@/cloudflare-env";
import { verifiedCounts } from "./collabs";
import { publicStartingRate } from "./creator-directory";
import { portfolioSummaries } from "./portfolio";
import { publicBrands } from "./profile-brand";
import { listPublicCreators } from "./profiles";

type PublicCreator = Awaited<ReturnType<typeof listPublicCreators>>[number];

/**
 * Listed creators with what their cards show: brand kit, verified jobs, portfolio count, formats, thumbnails and public
 * starting rate. These are extras: if one can't load, the creators are still listed without it.
 */
export async function enrichCreators(db: D1Database, all: PublicCreator[]) {
  const ids = all.map(creator => creator.userId);
  const [summaries, verified, brands] = await Promise.all([
    portfolioSummaries(db, ids).catch(error => { console.error("Directory portfolios unavailable", error); return new Map() as Awaited<ReturnType<typeof portfolioSummaries>>; }),
    verifiedCounts(db, ids).catch(error => { console.error("Directory verified counts unavailable", error); return new Map<string, number>(); }),
    publicBrands(db, ids),
  ]);
  return all.map(creator => {
    const summary = summaries.get(creator.userId);
    return { ...creator, brand: brands.get(creator.userId) ?? null, extras: { verified: verified.get(creator.userId) ?? 0, videos: summary?.count ?? 0, formats: summary?.formats ?? [], thumbnails: summary?.thumbnails ?? [], publicRate: publicStartingRate(creator.profile) } };
  });
}
export type ListedCreator = Awaited<ReturnType<typeof enrichCreators>>[number];
