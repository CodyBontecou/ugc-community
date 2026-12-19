import { getCloudflareContext } from "@opennextjs/cloudflare";
import { collectEvents } from "@/lib/analytics/ingest";
import { requestAsn, requestCountry } from "@/lib/analytics/model";
import { isStaff } from "@/lib/admin";
import { getServerSession } from "@/lib/auth/session";
import { hasSessionCookie } from "@/lib/public-site/request";

/** Signed in as staff (an admin or an admin's plus-address alias, like the QA account). Only a browser with a sign-in cookie costs a session lookup; failures count as not staff. */
const staffBrowser = (request: Request) => async () => {
  if (!hasSessionCookie(request)) return false;
  try { return isStaff((await getServerSession())?.user.email); }
  catch { return false; }
};

export async function POST(request: Request) {
  const context = await getCloudflareContext({ async: true });
  return collectEvents(request, async () => context.env, process.env.NODE_ENV === "production", requestCountry(request.headers, context.cf), requestAsn(context.cf as { asn?: unknown } | undefined), staffBrowser(request));
}
