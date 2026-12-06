import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { recordUnsubscribeReason, resubscribe, unsubscribe } from "@/lib/email-list/store";

/**
 * Unsubscribe by the token in every list email. Two callers:
 * - mail providers' one-click button (RFC 8058): POST with body "List-Unsubscribe=One-Click", token in the URL;
 * - the /email/unsubscribe page's forms: action = unsubscribe | reason | resubscribe.
 * No sign-in and no origin check: the token is the permission, and providers post from their own servers.
 * A GET never changes anything, because link scanners open every URL in an email.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const token = url.searchParams.get("token") || form.get("token");
  const action = form.get("action") || "unsubscribe";
  const db = (await boardBindings()).JOB_BOARD;
  const page = (query: string) => seeOther(`/email/unsubscribe?token=${encodeURIComponent(token || "")}&${query}`);
  try {
    if (form.get("List-Unsubscribe") === "One-Click") {
      await unsubscribe(db, token);
      return new Response("Unsubscribed", { status: 200 });
    }
    if (action === "reason") { await recordUnsubscribeReason(db, token, form.get("reason")); return page("done=1&thanks=1"); }
    if (action === "resubscribe") return page((await resubscribe(db, token)) ? "back=1" : "done=1");
    return page((await unsubscribe(db, token)) ? "done=1" : "invalid=1");
  } catch {
    return page("error=1");
  }
}
