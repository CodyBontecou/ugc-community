import { z } from "zod";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { accountLists, EMAIL_LISTS, EMAIL_SOURCES, setAccountList } from "@/lib/email-list/store";
import { accountOf, recordSignup, sendConfirmation } from "@/lib/email-list/http";

const noStore = { "Cache-Control": "private, no-store" };

/** The signed-in account's lists: for the one-click opt-ins and Settings › Email preferences. */
export async function GET() {
  const account = await accountOf();
  if (!account) return Response.json({ signedIn: false }, { headers: noStore });
  const lists = await accountLists((await boardBindings()).JOB_BOARD, account.email);
  return Response.json({ signedIn: true, email: account.email, emailVerified: account.emailVerified, lists }, { headers: noStore });
}

const change = z.object({ list: z.enum(EMAIL_LISTS), on: z.boolean(), source: z.enum(EMAIL_SOURCES).default("settings") }).strict();

export async function PUT(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const account = await accountOf();
  if (!account) return Response.json({ error: "Sign in to change your email preferences." }, { status: 401 });
  const parsed = change.safeParse(await readBody(request, 2_000).catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  try {
    const db = (await boardBindings()).JOB_BOARD;
    const result = await setAccountList(db, account, parsed.data.list, parsed.data.on, parsed.data.source);
    if (result.kind !== "off") { await sendConfirmation(request, result); await recordSignup(request, result, parsed.data.source); }
    return Response.json({ lists: await accountLists(db, account.email), state: result.kind === "pending" || result.kind === "limited" ? "check-inbox" : result.kind }, { headers: noStore });
  } catch {
    return Response.json({ error: "We couldn’t save that just now. Try again in a moment." }, { status: 503 });
  }
}
