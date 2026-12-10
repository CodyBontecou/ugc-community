import { getCloudflareContext } from "@opennextjs/cloudflare";
import { collectEvents } from "@/lib/analytics/ingest";
import { requestAsn, requestCountry } from "@/lib/analytics/model";
import { isAdmin } from "@/lib/admin";
import { getServerSession } from "@/lib/auth/session";
import { hasSessionCookie } from "@/lib/public-site/request";

/** Signed in as an admin. Only a browser with a sign-in cookie costs a session lookup; failures count as not admin. */
const adminBrowser = (request: Request) => async () => {
  if (!hasSessionCookie(request)) return false;
  try { return isAdmin((await getServerSession())?.user.email); }
  catch { return false; }
};

export async function POST(request: Request) {
  const context = await getCloudflareContext({ async: true });
  return collectEvents(request, async () => context.env, process.env.NODE_ENV === "production", requestCountry(request.headers, context.cf), requestAsn(context.cf as { asn?: unknown } | undefined), adminBrowser(request));
}
