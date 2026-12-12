import { boardBindings } from "@/lib/job-board/access";
import { answerReport, OUTCOMES, type Outcome } from "@/lib/job-board/listing-reports";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

// The buttons on /listing-report, and the one-click unsubscribe in each listing report email's List-Unsubscribe header
// (RFC 8058: a POST of "List-Unsubscribe=One-Click" to ?token=…, sent by the mail provider). The token authorises them.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let input: Record<string, unknown>;
  try { ({ input } = await readJsonOrForm(request)); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const secret = process.env.BETTER_AUTH_SECRET || "";
  const db = (await boardBindings()).JOB_BOARD;
  if (input["List-Unsubscribe"] === "One-Click") {
    const done = await answerReport(db, secret, new URL(request.url).searchParams.get("token") || "", "stop");
    return new Response(done ? "Unsubscribed" : "Unknown link", { status: done ? 200 : 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  const token = typeof input.token === "string" ? input.token : "", action = input.action;
  if (action !== "stop" && !OUTCOMES.includes(action as Outcome)) return seeOther(request, `/listing-report?token=${encodeURIComponent(token)}`);
  const done = await answerReport(db, secret, token, action as Outcome | "stop");
  return seeOther(request, `/listing-report?token=${encodeURIComponent(token)}${done ? `&done=${action}` : ""}`);
}
