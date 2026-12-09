import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { editionContent, renderEdition, upcomingEdition } from "@/lib/email-list/digest";
import { listOf, siteOrigin } from "@/lib/email-list/http";
import { changelogEmail, editionWeeks, LIST_AUDIENCE, upcomingChangelogEdition } from "@/lib/changelog";

/**
 * Admin: the upcoming Monday email for a list, as subscribers would get it (with a placeholder unsubscribe link).
 * ?list=jobs|creators&format=html|text. Renders even when the week has too little to send, so the page can say so.
 * &kind=changelog previews the next monthly changelog email for that list instead.
 */
export async function GET(request: Request) {
  if (!await boardAdmin()) return new Response("Admins only", { status: 403 });
  const params = new URL(request.url).searchParams;
  const list = listOf(params.get("list")), now = new Date(), edition = upcomingEdition(now), origin = siteOrigin(request);
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-ancestors 'self'" };
  const footer = { unsubscribeUrl: `${origin}/email/unsubscribe?token=preview`, preferencesUrl: `${origin}/dashboard/settings#email`, signedUpAt: now.toISOString(), postalAddress: process.env.EMAIL_POSTAL_ADDRESS || "[EMAIL_POSTAL_ADDRESS not set]", origin };
  if (params.get("kind") === "changelog") {
    const changelog = upcomingChangelogEdition(now), audience = LIST_AUDIENCE[list], weeks = editionWeeks(changelog, audience);
    if (!weeks.length) return new Response(`Nothing for ${audience} in ${changelog.month} yet, so this edition would be skipped.`, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
    const message = changelogEmail({ ...footer, audience, edition: changelog, weeks });
    if (params.get("format") === "text") return new Response(`Subject: ${message.subject}\n\n${message.text}`, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
    return new Response(message.html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }
  // Before the window opens, preview with the time it will open so the job and creator selection match the send.
  const at = now < edition.start ? edition.start : now;
  const content = await editionContent((await boardBindings()).JOB_BOARD, list, edition.start, at);
  const message = renderEdition(content, { ...footer, edition: edition.edition, now: edition.start });
  if (params.get("format") === "text") return new Response(`Subject: ${message.subject}\n\n${message.text}`, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(message.html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
