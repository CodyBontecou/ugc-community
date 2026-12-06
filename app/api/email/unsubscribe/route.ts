import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { recordUnsubscribeReason, resubscribe, subscriberByToken, unsubscribe } from "@/lib/email-list/store";

/**
 * Unsubscribe by the token in every list email. Two callers:
 * - mail providers' one-click button (RFC 8058): POST with body "List-Unsubscribe=One-Click", token in the URL;
 * - the /email/unsubscribe page's forms: action = unsubscribe | reason | resubscribe | alerts (stop job alerts to this address).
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
    if (action === "alerts") {
      // The list token proves this address gets our email, so it can stop the job alerts sent to it too.
      const subscriber = await subscriberByToken(db, token);
      if (subscriber) await db.prepare("UPDATE board_alerts SET unsubscribed_at=? WHERE email=? AND unsubscribed_at IS NULL").bind(new Date().toISOString(), subscriber.email).run();
      return page(subscriber ? "done=1&alerts=0" : "invalid=1");
    }
    return page((await unsubscribe(db, token)) ? "done=1" : "invalid=1");
  } catch {
    return page("error=1");
  }
}
