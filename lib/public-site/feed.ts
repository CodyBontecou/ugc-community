import type { D1Database } from "@/cloudflare-env";
import { boardFilterSnapshot, listBoardJobs, type JobFilters } from "@/lib/job-board/search";
import { PAY_TYPES } from "@/lib/job-board/display";
import { isTag } from "@/lib/job-board/tags";
import { minPayValue } from "@/lib/job-board/pay";
/** Feed filters from a query string. A tag page passes its own tag, which a ?tag= parameter can't override. */
export function feedFilters(params: Record<string, string | string[] | undefined>, fixedTag?: string): JobFilters {
  const one = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  const tag = fixedTag ?? one("tag");
  return {
    q: one("q").trim().slice(0, 100), pay: PAY_TYPES.some(type => type === one("pay")) ? one("pay") : "", page: Number(one("page")) || 1,
    tag: isTag(tag) ? tag : "", minPay: minPayValue(one("min")), sort: one("sort") === "pay" ? "pay" : "",
  };
}
export async function publicFeed(db: D1Database, filters: JobFilters) {
  const now = new Date().toISOString();
  const [result, snapshot] = await Promise.all([listBoardJobs(db, filters, now), boardFilterSnapshot(db, now)]);
  return { result, counts: snapshot.counts, validUntil: snapshot.validUntil };
}
