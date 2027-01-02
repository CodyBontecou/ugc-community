import { cookies } from "next/headers";

/** No better-auth session cookie: the Next pages' version of hasSessionCookie (./request.ts). A hint for what lists show, not an access check. */
export async function isSignedOut() {
  return !(await cookies()).getAll().some(c => /^(?:__Secure-)?better-auth\.session_token$/.test(c.name));
}
