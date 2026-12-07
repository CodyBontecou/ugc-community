import type { D1Database } from "@/cloudflare-env";
import { describeAlert, filterQuery, SITE } from "./alert-terms";
import { PAY_LABELS } from "./display";
import type { BoardJob } from "./model";
import { compensationSummary } from "./presentation";
import { filterClauses, PUBLIC_FIELDS, type JobFilters } from "./search";
import { parseTags, TAG_INFO } from "./tags";

// RSS 2.0 feed of the newest listings, optionally filtered like the board (/jobs.rss?tag=tiktok&pay=cash&min=100).
// For feed readers, Slack/Discord/Telegram bots, newsletters and aggregators.

const FEED_SIZE = 50;
const xml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"']/g, value => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[value]!);

export async function feedJobs(db: D1Database, filters: Omit<JobFilters, "page" | "sort">, now = new Date().toISOString()) {
  const { where, values } = filterClauses(filters, now);
  const rows = await db.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE ${where} ORDER BY published_at DESC, id LIMIT ?`).bind(...values, FEED_SIZE).all<BoardJob>();
  return rows.results;
}

export function rssDocument(jobs: BoardJob[], filters: Omit<JobFilters, "page" | "sort">, now = new Date()) {
  const query = filterQuery(filters);
  const what = describeAlert({ q: filters.q, pay: filters.pay, tag: filters.tag || "", minPay: filters.minPay, maxPay: filters.maxPay });
  const title = what === "All new UGC jobs" ? "UGC jobs — ugc.community" : `${what} — ugc.community`;
  const items = jobs.map(job => {
    const link = `${SITE}/jobs/${encodeURIComponent(job.id)}`;
    const pay = `${compensationSummary(job.compensation_text, job.compensation_type)} (${PAY_LABELS[job.compensation_type] || "Pay not specified"})`;
    const summary = job.description.replace(/\s+/g, " ").trim();
    const description = `${pay}. ${summary.length > 400 ? `${summary.slice(0, 399)}…` : summary}`;
    return `<item><title>${xml(`${job.title} at ${job.company}`)}</title><link>${link}</link><guid isPermaLink="true">${link}</guid>`
      + (job.published_at ? `<pubDate>${new Date(job.published_at).toUTCString()}</pubDate>` : "")
      + `<description>${xml(description)}</description>`
      + parseTags(job.tags).map(tag => `<category>${xml(TAG_INFO[tag].label)}</category>`).join("") + "</item>";
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>`
    + `<title>${xml(title)}</title><link>${xml(`${SITE}/jobs${query}`)}</link><description>${xml(`Reviewed UGC jobs posted by brands: ${what}.`)}</description>`
    + `<language>en</language><lastBuildDate>${now.toUTCString()}</lastBuildDate><ttl>30</ttl>`
    + `<atom:link href="${xml(`${SITE}/jobs.rss${query}`)}" rel="self" type="application/rss+xml"/>${items}</channel></rss>`;
}
