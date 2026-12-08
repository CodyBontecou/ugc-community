import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { INVITE_REPORT_REASONS, reportInviteByToken, setInvitesOffByToken, type InviteReportReason } from "@/lib/job-board/invites";
import { notifyAdminsOfInviteReport } from "@/lib/job-board/space-report-email";

/**
 * The invite email's settings: turn invites off or back on, or report the invite. Two callers:
 * - mail providers' one-click unsubscribe (RFC 8058): POST "List-Unsubscribe=One-Click", token in the URL → invites off;
 * - the /email/invites page's forms: action = off | on | report (with reason).
 * The signed token is the permission, so no sign-in and no origin check. A GET never changes anything (link scanners).
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const token = url.searchParams.get("token") || form.get("token");
  const secret = process.env.BETTER_AUTH_SECRET || "";
  const db = (await boardBindings()).JOB_BOARD;
  const page = (query: string) => seeOther(`/email/invites?token=${encodeURIComponent(token || "")}&${query}`);
  try {
    if (form.get("List-Unsubscribe") === "One-Click") {
      await setInvitesOffByToken(db, secret, token, true);
      return new Response("Invites turned off", { status: 200 });
    }
    const action = form.get("action");
    if (action === "report") {
      const reason = form.get("reason") as InviteReportReason;
      if (!(reason in INVITE_REPORT_REASONS)) return page("error=1");
      const listing = await reportInviteByToken(db, secret, token, reason);
      if (listing) await notifyAdminsOfInviteReport({ company: listing.company, title: listing.title, reason: INVITE_REPORT_REASONS[reason] });
      return page("reported=1");
    }
    const off = action !== "on";
    return page((await setInvitesOffByToken(db, secret, token, off)) ? (off ? "off=1" : "on=1") : "invalid=1");
  } catch {
    return page("error=1");
  }
}
