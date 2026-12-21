import { NextResponse } from "next/server";
import { prefersMarkdown } from "./lib/agent-content/negotiation";
import { agentRedirect, jobMarkdownId, MARKDOWN_PATH_HEADER } from "./lib/agent-content/agent-paths";
import { RETURN_TO_HEADER } from "./lib/auth/callback";
import type { NextRequest } from "next/server";

// AI and scraper bots to block at the edge
const BLOCKED_USER_AGENTS = [
  "GPTBot",
  "ChatGPT-User",
  "anthropic-ai",
  "Claude-Web",
  "ClaudeBot",
  "CCBot",
  "Google-Extended",
  "cohere-ai",
  "Bytespider",
  "PerplexityBot",
  "YouBot",
  "Diffbot",
];

// Hosts that were never creator portfolios
const NON_PORTFOLIO_HOSTS = new Set(["www", "ugc", "app"]);

/**
 * Whether the request is for a creator portfolio subdomain (johndoe.ugc.community).
 * Hosted portfolios are retired: those hosts redirect to the main site. Preview hosts
 * such as *.workers.dev and nested subdomains are left alone.
 */
function isRetiredPortfolioHost(request: NextRequest): boolean {
  const hostname = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const baseDomain = (process.env.NEXT_PUBLIC_DOMAIN || "ugc.community").toLowerCase();
  const suffix = `.${baseDomain}`;
  if (!hostname.endsWith(suffix)) return false;
  const subdomain = hostname.slice(0, -suffix.length);
  return !!subdomain && !subdomain.includes(".") && !NON_PORTFOLIO_HOSTS.has(subdomain);
}

/**
 * Rewrites to the Markdown route. The page path also goes in a request header: on Next/OpenNext the route handler
 * sees the original URL, not the rewritten query, so `?path=` alone served every page as the job feed.
 */
function markdownRewrite(request: NextRequest, url: URL, path: string) {
  const headers = new Headers(request.headers);
  headers.set(MARKDOWN_PATH_HEADER, path);
  return NextResponse.rewrite(url, { request: { headers } });
}

export function middleware(request: NextRequest) {
  if (isRetiredPortfolioHost(request)) {
    const baseDomain = process.env.NEXT_PUBLIC_DOMAIN || "ugc.community";
    return NextResponse.redirect(`https://${baseDomain}/`, 301);
  }

  // =====================================================
  // Main App Middleware (non-portfolio requests)
  // =====================================================
  const userAgent = request.headers.get("user-agent") || "";
  const pathname = request.nextUrl.pathname;

  // Fallback: Redirect Better Auth's default error page to our custom one
  // (onAPIError.errorURL handles this normally, but this catches edge cases)
  if (pathname === "/api/auth/error") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/error";
    return NextResponse.redirect(url);
  }

  // Block known AI bots from API routes
  if (pathname.startsWith("/api/") && pathname !== "/api/v1" && !pathname.startsWith("/api/v1/")) {
    const isBlockedBot = BLOCKED_USER_AGENTS.some((bot) =>
      userAgent.toLowerCase().includes(bot.toLowerCase())
    );

    if (isBlockedBot) {
      return new NextResponse("Access denied", { status: 403 });
    }
  }

  // Guessed URLs (a folder's llms.txt, Apple's sized touch icons) go where the real thing is (lib/agent-content/agent-paths.ts).
  const redirect = ["GET", "HEAD"].includes(request.method) ? agentRedirect(pathname) : null;
  if (redirect) return NextResponse.redirect(new URL(redirect, request.url), 301);
  const markdownJob = ["GET", "HEAD"].includes(request.method) ? jobMarkdownId(pathname, request.headers.get("Accept")) : null;
  if (markdownJob) {
    const url = request.nextUrl.clone();
    url.pathname = "/site-content.md";
    url.searchParams.set("path", `/jobs/${markdownJob}`);
    return markdownRewrite(request, url, `/jobs/${markdownJob}`);
  }

  const markdownPaths = new Set(["/", "/jobs", "/about", "/contact", "/guide", "/docs"]);
  if (["GET", "HEAD"].includes(request.method) && markdownPaths.has(pathname) && prefersMarkdown(request.headers.get("Accept"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/site-content.md";
    url.searchParams.set("path", pathname);
    return markdownRewrite(request, url, pathname);
  }

  // The dashboard layout sends signed-out visitors to /sign-in with this as the return path (lib/auth/callback.ts),
  // so a link from a brand email (e.g. /dashboard/postings?job=…) lands back on that page after sign-in.
  let response: NextResponse;
  if (pathname.startsWith("/dashboard")) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(RETURN_TO_HEADER, `${pathname}${request.nextUrl.search}`.slice(0, 500));
    response = NextResponse.next({ request: { headers: requestHeaders } });
  } else {
    response = NextResponse.next();
  }

  // Security headers
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Content-Security-Policy", "frame-ancestors *");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Prevent search engines from indexing API routes
  if (pathname.startsWith("/api/")) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     *
     * Static files are not excluded, so requests for any path on a retired
     * portfolio subdomain still reach the redirect above.
     */
    "/((?!_next/static|_next/image).*)",
  ],
};
