import { prefersMarkdown } from "../agent-content/negotiation";
/** A better-auth session cookie is present. Only a hint (the Worker never reads the session): it unlocks the filters. */
export const hasSessionCookie = (request: Request) => (request.headers.get("cookie") || "").split(";").some(c => /^(?:__Secure-)?better-auth\.session_token=/.test(c.trim()));

/**
 * The job id of a job page the public Worker renders: signed-out visitors only. A signed-in visitor's page shows their
 * saved state and quick apply, which need the session, so Next serves it. The Worker hands unknown jobs back to Next.
 */
export function publicJobId(request: Request): string | null {
 const match = /^\/jobs\/([A-Za-z0-9-]{1,64})$/.exec(new URL(request.url).pathname);
 return match && !hasSessionCookie(request) ? match[1] : null;
}

/**
 * The slug of a creator profile the public Worker renders: signed-out visitors only. Signed in, the page can offer a
 * brand "Invite to apply" and hide the creator's own visit from their view count, which need the session, so Next
 * serves it. The Worker hands unknown creators, and ones whose page needs Next, back to Next.
 */
export function publicCreatorSlug(request: Request): string | null {
 const match = /^\/ugc-creators\/([a-z0-9-]{1,60})$/.exec(new URL(request.url).pathname);
 return match && !hasSessionCookie(request) ? match[1] : null;
}

export function publicDocumentRequest(request: Request) {
 const url = new URL(request.url);
 return request.method === "GET" && (["/", "/jobs"].includes(url.pathname) || publicJobId(request) !== null || publicCreatorSlug(request) !== null) && !url.searchParams.has("subdomain") && !prefersMarkdown(request.headers.get("Accept")) && !["RSC", "Next-Router-State-Tree", "Next-Action", "Next-Url", "Next-Router-Prefetch", "Next-Router-Segment-Prefetch", "X-Nextjs-Data"].some(h => request.headers.has(h));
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
