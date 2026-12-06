import { prefersMarkdown } from "../agent-content/negotiation";
export function publicDocumentRequest(request: Request) {
 const url = new URL(request.url);
 return request.method === "GET" && ["/", "/jobs"].includes(url.pathname) && !url.searchParams.has("subdomain") && !prefersMarkdown(request.headers.get("Accept")) && !["RSC", "Next-Router-State-Tree", "Next-Action", "Next-Url", "Next-Router-Prefetch", "Next-Router-Segment-Prefetch", "X-Nextjs-Data"].some(h => request.headers.has(h));
}

/**
 * www.ugc.community redirects to ugc.community. Sign-in only works on the main host: the auth client calls
 * https://ugc.community, so from www every sign-in request was cross-origin and the browser blocked it.
 * 301 for GET/HEAD; 308 for anything else so the method and body survive.
 */
export function canonicalHostRedirect(request: Request): Response | null {
 const url = new URL(request.url);
 if (url.hostname !== "www.ugc.community") return null;
 url.hostname = "ugc.community"; url.protocol = "https:"; url.port = "";
 const status = ["GET", "HEAD"].includes(request.method) ? 301 : 308;
 return new Response(null, { status, headers: { Location: url.toString(), "Cache-Control": "public, max-age=86400" } });
}
