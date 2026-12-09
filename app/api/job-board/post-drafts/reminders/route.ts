import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { optBackIntoReminders, optOutOfReminders } from "@/lib/job-board/post-drafts";

/**
 * Turns the "finish your listing" reminder (lib/job-board/post-drafts.ts) off, or back on, for one account. Two callers:
 * - mail providers' one-click button (RFC 8058): POST with body "List-Unsubscribe=One-Click", token in the URL;
 * - the /email/listing-reminders page's forms: action = off | on.
 * The signed token is the permission, so no sign-in and no origin check. A GET never changes anything (link scanners).
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const token = url.searchParams.get("token") || form.get("token");
  const secret = process.env.BETTER_AUTH_SECRET || "";
  const db = (await boardBindings()).JOB_BOARD;
  const page = (query: string) => seeOther(`/email/listing-reminders?token=${encodeURIComponent(token || "")}&${query}`);
  try {
    if (form.get("List-Unsubscribe") === "One-Click") {
      await optOutOfReminders(db, secret, token);
      return new Response("Unsubscribed", { status: 200 });
    }
    if (form.get("action") === "on") return page((await optBackIntoReminders(db, secret, token)) ? "on=1" : "invalid=1");
    return page((await optOutOfReminders(db, secret, token)) ? "off=1" : "invalid=1");
  } catch {
    return page("error=1");
  }
}
