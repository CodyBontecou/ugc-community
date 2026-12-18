import type { D1Database } from "@/cloudflare-env";
import { setAccountList } from "./store";
import { recordSignup, sendConfirmation } from "./http";

/**
 * "Email me new jobs every Monday" on the quick-apply form (docs/email-lists.md). Called after an application is sent,
 * by the signed-in apply route and by the write-first draft's send step, when the creator ticked it. Subscribes the
 * account to the jobs list with source "applied": directly when its email is verified (every applicant's is: sending
 * requires it), otherwise through the usual confirmation email. Never fails the application: errors are logged.
 */
export async function subscribeApplicant(request: Request, db: D1Database, account: { id: string; email: string; emailVerified: boolean | null }) {
  try {
    const result = await setAccountList(db, { ...account, emailVerified: Boolean(account.emailVerified) }, "jobs", true, "applied");
    if (result.kind === "off") return;
    await sendConfirmation(request, result);
    await recordSignup(request, result, "applied");
  } catch (error) {
    console.error("Jobs email opt-in after applying failed", error instanceof Error ? error.message : error);
  }
}
