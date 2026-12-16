import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

import { ensureAppleClientSecret } from "@/lib/auth/providers";

const handler = toNextJsHandler(auth);

// Apple's client secret is signed on demand; it must be ready before a callback is handled.
export async function GET(request: Request) {
  await ensureAppleClientSecret();
  return handler.GET(request);
}

export async function POST(request: Request) {
  await ensureAppleClientSecret();
  return handler.POST(request);
}
