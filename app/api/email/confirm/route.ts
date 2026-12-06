import { boardBindings } from "@/lib/job-board/access";
import { confirm } from "@/lib/email-list/store";

/** The link in the confirmation email. Opening it twice still lands on "You're on the list". */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const subscriber = await confirm((await boardBindings()).JOB_BOARD, token).catch(() => null);
  const target = subscriber ? `/email/confirmed?list=${subscriber.list}` : "/email/confirmed?state=expired";
  return new Response(null, { status: 303, headers: { Location: target, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
