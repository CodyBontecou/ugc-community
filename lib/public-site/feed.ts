import type { D1Database } from "@/cloudflare-env";
import { boardFilterSnapshot, facetCounts, listBoardJobs, type JobFilters } from "@/lib/job-board/search";
import { PAY_TYPES } from "@/lib/job-board/display";
import { isTag } from "@/lib/job-board/tags";
import { payRange, sortValue } from "@/lib/job-board/pay";
import { homeShowcase, railSource, type TopOptions } from "@/lib/job-board/showcase";
import { railPool } from "@/components/showcase/rail";
import { homeCreators } from "@/lib/job-board/creator-listing";
/** Feed filters from a query string. A tag page passes its own tag, which a ?tag= parameter can't override. */
export function feedFilters(params: Record<string, string | string[] | undefined>, fixedTag?: string): JobFilters {
  const one = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  const tag = fixedTag ?? one("tag");
  return {
    q: one("q").trim().slice(0, 100), pay: PAY_TYPES.some(type => type === one("pay")) ? one("pay") : "", page: Number(one("page")) || 1,
    tag: isTag(tag) ? tag : "", ...payRange(one), sort: sortValue(one("sort")),
  };
}
export async function publicFeed(db: D1Database, filters: JobFilters) {
  const now = new Date().toISOString();
  // Unfiltered pages use the snapshot's counts; a filtered page counts within its other filters.
  const filtered = Boolean(filters.q || filters.pay || filters.tag || filters.minPay || filters.maxPay !== null && filters.maxPay !== undefined);
  const [result, snapshot, facets] = await Promise.all([listBoardJobs(db, filters, now), boardFilterSnapshot(db, now), filtered ? facetCounts(db, filters, now) : null]);
  return { result, counts: facets || snapshot.counts, validUntil: snapshot.validUntil };
}

/** A better-auth session cookie is present. Only a hint (the Worker never reads the session): it unlocks the filters. */
export const hasSessionCookie = (request: Request) => (request.headers.get("cookie") || "").split(";").some(c => /^(?:__Secure-)?better-auth\.session_token=/.test(c.trim()));

/**
 * The rail (every v3 page) and, on the homepage, the card rows and ranked table plus the Creators view's cards. The
 * creators are extras: if they can't load, the jobs still show and the Creators view says so.
 */
export async function showcaseData(db: D1Database, home: boolean, top: TopOptions = {}) {
  const now = new Date().toISOString();
  const [rail, showcase, creators] = await Promise.all([railSource(db, now), home ? homeShowcase(db, now, top) : null,
    home ? homeCreators(db).catch(error => { console.error("Homepage creators unavailable", error); return null; }) : null]);
  return { pool: railPool(rail.featured, rail.held), home: showcase, creators, validUntil: rail.validUntil };
}

/** No search, filter, sort or page: the homepage shows the v3 showcase. Tracking parameters (utm_*, fbclid) don't count. */
export const unfiltered = (filters: JobFilters) => !filters.q && !filters.pay && !filters.tag && !filters.minPay && (filters.maxPay === null || filters.maxPay === undefined) && !filters.sort && (filters.page || 1) <= 1;
