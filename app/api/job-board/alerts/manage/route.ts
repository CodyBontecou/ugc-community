import { boardBindings } from "@/lib/job-board/access";
import { manageAlerts, type ManageAction } from "@/lib/job-board/alerts";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

const ACTIONS: ManageAction[] = ["confirm", "unsubscribe", "unsubscribe_all", "daily", "weekly"];

// The buttons on /alerts (confirm, change frequency, unsubscribe), and the one-click unsubscribe in every alert email's
// List-Unsubscribe header (RFC 8058: a POST of "List-Unsubscribe=One-Click" to ?token=…&action=unsubscribe, sent by the
// mail provider without an Origin). The token from the email authorises them.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const query = new URL(request.url).searchParams;
  let input: Record<string, unknown>;
  try { ({ input } = await readJsonOrForm(request)); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const secret = process.env.BETTER_AUTH_SECRET || "";
  if (input["List-Unsubscribe"] === "One-Click") {
    const done = await manageAlerts((await boardBindings()).JOB_BOARD, secret, query.get("token") || "", "unsubscribe");
    return new Response(done ? "Unsubscribed" : "Unknown link", { status: done ? 200 : 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const token = typeof input.token === "string" ? input.token : "", action = input.action as ManageAction;
  const id = typeof input.id === "string" ? input.id.slice(0, 64) : undefined;
  if (!ACTIONS.includes(action)) return seeOther(request, `/alerts?token=${encodeURIComponent(token)}`);
  const done = await manageAlerts((await boardBindings()).JOB_BOARD, secret, token, action, id);
  return seeOther(request, done ? `/alerts?token=${encodeURIComponent(token)}&done=${done === "limit" ? "limit" : action}` : "/alerts?status=invalid-link");
}
