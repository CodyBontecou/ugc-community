import { getCloudflareContext } from "@opennextjs/cloudflare";
import { HOSTING_ASNS, requestAsn } from "@/lib/analytics/model";

/**
 * The network's ASN when a sign-up comes from a cloud or hosting network (lib/analytics/model.ts HOSTING_ASNS),
 * else null. People sign up from homes, phones and consumer VPNs, not from servers.
 *
 * Why: from 2026-12-11 a script posted strangers' addresses (many at law firms) to the feed's sign-up form,
 * ~3 an hour from rotating IPv6 addresses, so a per-IP limit can't catch it. 62 of its 79 requests in two days
 * came from Vultr (AS20473). This is the usual "subscription bombing" that buries a victim's inbox, and every
 * request made us send a confirmation email they never asked for.
 */
export function hostingAsn(cf?: { asn?: unknown } | null): number | null {
  const asn = requestAsn(cf);
  return asn !== null && HOSTING_ASNS.has(asn) ? asn : null;
}

/**
 * True when this request comes from a hosting network: the caller then answers as usual ("check your inbox") but
 * stores and sends nothing, so a script learns nothing. Each block is logged (Workers logs, "Email sign-up blocked")
 * so the effect can be counted. Fails open off Cloudflare (local development).
 */
export async function signupFromHostingNetwork(route: string): Promise<boolean> {
  let cf: { asn?: unknown } | undefined;
  try { cf = (await getCloudflareContext({ async: true })).cf as { asn?: unknown } | undefined; } catch { return false; }
  const asn = hostingAsn(cf);
  if (asn === null) return false;
  console.warn("Email sign-up blocked: hosting network", { route, asn });
  return true;
}
