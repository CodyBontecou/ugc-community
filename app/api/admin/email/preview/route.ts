import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { editionContent, renderEdition, upcomingEdition } from "@/lib/email-list/digest";
import { listOf, siteOrigin } from "@/lib/email-list/http";

/**
 * Admin: the upcoming Monday email for a list, as subscribers would get it (with a placeholder unsubscribe link).
 * ?list=jobs|creators&format=html|text. Renders even when the week has too little to send, so the page can say so.
 */
export async function GET(request: Request) {
  if (!await boardAdmin()) return new Response("Admins only", { status: 403 });
  const params = new URL(request.url).searchParams;
  const list = listOf(params.get("list")), now = new Date(), edition = upcomingEdition(now), origin = siteOrigin(request);
  // Before the window opens, preview with the time it will open so the job and creator selection match the send.
  const at = now < edition.start ? edition.start : now;
  const content = await editionContent((await boardBindings()).JOB_BOARD, list, edition.start, at);
  const message = renderEdition(content, { edition: edition.edition, now: edition.start, unsubscribeUrl: `${origin}/email/unsubscribe?token=preview`, preferencesUrl: `${origin}/dashboard/settings#email`, signedUpAt: now.toISOString(), postalAddress: process.env.EMAIL_POSTAL_ADDRESS || "[EMAIL_POSTAL_ADDRESS not set]", origin });
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-ancestors 'self'" };
  if (params.get("format") === "text") return new Response(`Subject: ${message.subject}\n\n${message.text}`, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(message.html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
