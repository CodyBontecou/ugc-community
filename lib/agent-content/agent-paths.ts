import { prefersMarkdown } from "./negotiation";

/**
 * URLs that agents and Apple devices ask for and that used to answer 404 (Cloudflare 404 log, 2026-12-14..20).
 * Pure functions so middleware.ts stays a thin dispatcher and the rules are tested on their own.
 */

/** Set by middleware.ts on rewrites to /site-content.md: the page whose Markdown is wanted. */
export const MARKDOWN_PATH_HEADER = "x-ugc-markdown-path";

const JOB_ID = "[A-Za-z0-9-]{1,64}";

/** The job whose Markdown is wanted: /jobs/<id>.md, or /jobs/<id> with Accept: text/markdown. */
export function jobMarkdownId(pathname: string, accept: string | null): string | null {
  const file = new RegExp(`^/jobs/(${JOB_ID})\\.md$`).exec(pathname);
  if (file) return file[1];
  const page = new RegExp(`^/jobs/(${JOB_ID})$`).exec(pathname);
  return page && prefersMarkdown(accept) ? page[1] : null;
}

/**
 * Permanent redirects for guessed URLs:
 * - /jobs/<id>/llms.txt -> /jobs/<id>.md, and any other non-root llms.txt -> /llms.txt (agents look for one per folder);
 * - /apple-touch-icon-<size>[-precomposed].png -> /apple-touch-icon.png (iOS asks for sized names before the plain one).
 */
export function agentRedirect(pathname: string): string | null {
  const job = new RegExp(`^/jobs/(${JOB_ID})/llms\\.txt$`).exec(pathname);
  if (job) return `/jobs/${job[1]}.md`;
  if (pathname !== "/llms.txt" && pathname.endsWith("/llms.txt")) return "/llms.txt";
  if (/^\/apple-touch-icon-[A-Za-z0-9-]+\.png$/.test(pathname) && pathname !== "/apple-touch-icon-precomposed.png") return "/apple-touch-icon.png";
  return null;
}
