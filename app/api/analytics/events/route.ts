import { getCloudflareContext } from "@opennextjs/cloudflare";
import { collectEvents } from "@/lib/analytics/ingest";
import { requestAsn, requestCountry } from "@/lib/analytics/model";
export async function POST(request: Request) {
  const context = await getCloudflareContext({ async: true });
  return collectEvents(request, async () => context.env, process.env.NODE_ENV === "production", requestCountry(request.headers, context.cf), requestAsn(context.cf as { asn?: unknown } | undefined));
}
