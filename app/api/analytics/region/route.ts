import { getCloudflareContext } from "@opennextjs/cloudflare";
import { regionRule, requestCountry } from "@/lib/analytics/model";

// Tells the browser whether analytics needs opt-in here (EEA/UK/CH) or is on by default.
// Public pages are cached for everyone, so the page itself cannot carry this answer.
// The country is not stored or returned.
export async function GET(request: Request) {
  let cf: { country?: unknown } | undefined;
  try { cf = (await getCloudflareContext({ async: true })).cf as { country?: unknown } | undefined; } catch { /* Not on Cloudflare. */ }
  const country = requestCountry(request.headers, cf);
  const rule = !country && process.env.NODE_ENV !== "production" ? "opt-out" : regionRule(country);
  return Response.json({ rule }, { headers: { "Cache-Control": "private, no-store", Vary: "*" } });
}
