import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { optBackIntoNudges, optOutOfNudges } from "@/lib/job-board/creator-nudges";

/**
 * Turns the creator tip emails (lib/job-board/creator-nudges.ts) off, or back on, for one account. Two callers:
 * - mail providers' one-click button (RFC 8058): POST with body "List-Unsubscribe=One-Click", token in the URL;
 * - the /email/creator-tips page's forms: action = off | on.
 * The signed token is the permission, so no sign-in and no origin check. A GET never changes anything (link scanners).
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const token = url.searchParams.get("token") || form.get("token");
  const secret = process.env.BETTER_AUTH_SECRET || "";
  const db = (await boardBindings()).JOB_BOARD;
  const page = (query: string) => seeOther(`/email/creator-tips?token=${encodeURIComponent(token || "")}&${query}`);
  try {
    if (form.get("List-Unsubscribe") === "One-Click") {
      await optOutOfNudges(db, secret, token);
      return new Response("Unsubscribed", { status: 200 });
    }
    if (form.get("action") === "on") return page((await optBackIntoNudges(db, secret, token)) ? "on=1" : "invalid=1");
    return page((await optOutOfNudges(db, secret, token)) ? "off=1" : "invalid=1");
  } catch {
    return page("error=1");
  }
}
