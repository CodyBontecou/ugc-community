import { boardBindings } from "@/lib/job-board/access";
import { feedJobs, rssDocument } from "@/lib/job-board/rss";
import { feedFilters } from "@/lib/public-site/feed";

// /jobs.rss: the newest listings as RSS, filtered by the same q, pay, tag, min and max parameters as /jobs.
export async function GET(request: Request) {
  const { q, pay, tag, minPay, maxPay } = feedFilters(Object.fromEntries(new URL(request.url).searchParams));
  try {
    const jobs = await feedJobs((await boardBindings()).JOB_BOARD, { q, pay, tag, minPay, maxPay });
    return new Response(rssDocument(jobs, { q, pay, tag, minPay, maxPay }), { headers: {
      "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*",
    } });
  } catch {
    return new Response("Feed temporarily unavailable", { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } });
  }
}
