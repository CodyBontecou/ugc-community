import { readBody } from "./http";

/** A small request body sent as JSON (from scripts) or as an HTML form (the no-JavaScript forms on public pages). */
export async function readJsonOrForm(request: Request, max = 8_000): Promise<{ input: Record<string, unknown>; form: boolean }> {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const length = Number(request.headers.get("content-length") || 0);
    if (length > max) throw new Error("Request too large");
    const data = await request.formData();
    const input: Record<string, unknown> = {};
    for (const [key, value] of data) if (typeof value === "string") input[key] = value.slice(0, 2000);
    return { input, form: true };
  }
  const body = await readBody(request, max);
  return { input: typeof body === "object" && body ? body as Record<string, unknown> : {}, form: false };
}

/** A 303 back to one of our own pages after a form post. */
export function seeOther(request: Request, path: string) {
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  return new Response(null, { status: 303, headers: { Location: new URL(path, origin).href, "Cache-Control": "no-store" } });
}
