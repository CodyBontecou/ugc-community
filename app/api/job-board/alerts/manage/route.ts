import { boardBindings } from "@/lib/job-board/access";
import { manageAlerts, type ManageAction } from "@/lib/job-board/alerts";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

const ACTIONS: ManageAction[] = ["confirm", "unsubscribe", "unsubscribe_all", "daily", "weekly"];

// The buttons on /alerts: confirm, change frequency, unsubscribe. The token from the email authorises them.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let input: Record<string, unknown>;
  try { ({ input } = await readJsonOrForm(request)); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const token = typeof input.token === "string" ? input.token : "", action = input.action as ManageAction;
  const id = typeof input.id === "string" ? input.id.slice(0, 64) : undefined;
  const secret = process.env.BETTER_AUTH_SECRET || "";
  if (!ACTIONS.includes(action)) return seeOther(request, `/alerts?token=${encodeURIComponent(token)}`);
  const done = await manageAlerts((await boardBindings()).JOB_BOARD, secret, token, action, id);
  return seeOther(request, done ? `/alerts?token=${encodeURIComponent(token)}&done=${action}` : "/alerts?status=invalid-link");
}
