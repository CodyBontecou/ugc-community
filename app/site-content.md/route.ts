import { boardBindings } from "@/lib/job-board/access";
import { listBoardJobs, PUBLIC_FIELDS, VISIBLE, visibleBindings } from "@/lib/job-board/search";
import type { BoardJob } from "@/lib/job-board/model";
import { PAY_LABELS, safeLink } from "@/lib/job-board/model";
import { goPath } from "@/lib/job-board/display";
import { MARKDOWN_PATH_HEADER } from "@/lib/agent-content/agent-paths";
import { informationMarkdown, informationPages } from "@/lib/agent-content/pages";

export const dynamic = "force-dynamic";
const escape = (value: string) => value.replace(/([\\`*_{}\[\]<>#!|])/g, "\\$1");

/** One listing as Markdown: in the /jobs feed (### headings) and on its own at /jobs/<id>.md (# heading). */
function jobMarkdown(job: BoardJob, heading: "#" | "###") {
  let body = `${heading} ${escape(job.title)}\n\nCompany: ${escape(job.company)}\n\n${PAY_LABELS[job.compensation_type]}\n\n${escape(job.description)}\n\nCompensation: ${escape(job.compensation_text)}\n\n`;
  for (const [label, value] of [["Deliverables", job.deliverables], ["Eligibility", job.eligibility], ["Usage rights", job.usage_rights], ["Closes (UTC)", job.closing_at], ["Posted", job.published_at], ["Reviewed", job.verified_at]]) body += `${label}: ${escape(value || "Not stated")}\n\n`;
  const application = safeLink(job.application_url);
  if (job.email_apply_enabled) body += `[Quick apply by email](https://ugc.community/jobs/${encodeURIComponent(job.id)}/apply)\n\n`;
  // Through /go, like the site's own buttons, so clicks from AI answers are counted and the brand sees where they came from.
  if (application) body += `[${job.email_apply_enabled ? "Or apply on" : "Apply on"} the brand’s site](https://ugc.community${goPath(job.id)})\n\n`;
  return body;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = request.headers.get(MARKDOWN_PATH_HEADER) || url.searchParams.get("path") || "/";
  let body: string;
  const page = path.slice(1);
  if (Object.hasOwn(informationPages, page)) {
    body = informationMarkdown(informationPages[page as keyof typeof informationPages]);
  } else if (path === "/" || path === "/jobs") {
    body = "# ugc.community — UGC jobs and creator opportunities\n\nFind reviewed UGC jobs posted by brands. Free to read without an account; seeing every job and creator in a list takes a free account. Brands can submit jobs for free during launch. Creators can save a reusable profile and quick apply to email-enabled jobs. Other applications go to the brand’s own link.\n\n";
    try {
      const result = await listBoardJobs((await boardBindings()).JOB_BOARD, {
        q: (url.searchParams.get("q") || "").slice(0, 100),
        pay: url.searchParams.get("pay") || "", page: Number(url.searchParams.get("page")) || 1,
      });
      body += `## Current opportunities\n\n${result.total} opportunities. Page ${result.page} of ${Math.max(1, Math.ceil(result.total / result.pageSize))}.\n\n`;
      if (!result.jobs.length) body += "No opportunities are available for this search. Try [clearing filters](https://ugc.community/jobs) or [submit a job](https://ugc.community/post-job).\n\n";
      for (const job of result.jobs) body += jobMarkdown(job, "###");
      if (result.page * result.pageSize < result.total) {
        const next = new URLSearchParams(url.searchParams);
        next.delete("path"); next.set("page", String(result.page + 1));
        body += `[Next page](https://ugc.community/jobs?${next})\n\n`;
      }
    } catch {
      body += "## Feed temporarily unavailable\n\nCurrent opportunities could not be loaded. Please try again shortly; this does not mean there are no jobs.\n\n";
    }
    body += "## How the board works\n\nEvery listing is reviewed before publication. Compensation labels distinguish guaranteed cash, base plus variable, performance-only, affiliate, and gifted or unpaid opportunities. Missing terms are marked as not stated. Listings leave the feed after their closing date. Review does not guarantee payment or employer legitimacy.\n\n[Browse jobs](https://ugc.community/jobs) · [Post a job](https://ugc.community/post-job) · [Agent guide](https://ugc.community/guide) · [About](https://ugc.community/about) · [Contact](https://ugc.community/contact) · [Privacy](https://ugc.community/privacy) · [Terms](https://ugc.community/terms)\n";
  } else if (/^\/jobs\/[A-Za-z0-9-]{1,64}$/.test(path)) {
    const id = path.slice("/jobs/".length);
    let job: BoardJob | null;
    try {
      job = await (await boardBindings()).JOB_BOARD.prepare(`SELECT ${PUBLIC_FIELDS} FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(id, ...visibleBindings(new Date().toISOString())).first<BoardJob>();
    } catch {
      return new Response("# Listing temporarily unavailable\n\nThis listing could not be loaded. Please try again shortly; this does not mean it has closed.\n", { status: 503, headers: { "Content-Type": "text/markdown; charset=utf-8", "Retry-After": "30", Vary: "Accept" } });
    }
    if (!job) return new Response("# Listing not found\n\nThis job is closed, expired or never existed. Browse [current jobs](https://ugc.community/jobs).\n", { status: 404, headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" } });
    body = jobMarkdown(job, "#") + `Source: https://ugc.community/jobs/${encodeURIComponent(job.id)} (ugc.community). Re-fetch before relying on these terms.\n`;
    return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Link: `<https://ugc.community/jobs/${encodeURIComponent(job.id)}>; rel="canonical"`, "X-Robots-Tag": "noindex" } });
  } else {
    return new Response("# Page not found\n\nUse the [agent guide](https://ugc.community/guide) to find public resources.\n", { status: 404, headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" } });
  }
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
