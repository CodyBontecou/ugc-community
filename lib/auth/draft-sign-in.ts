import { auth } from "./index";

/**
 * A one-time sign-in link for an address that just proved itself by following an application draft's confirm link
 * (lib/job-board/application-drafts.ts). It is better-auth's own magic link, stored the way its magic-link plugin
 * stores one (plain token, "magic-link:" identifier, 5 minutes), so better-auth verifies it, creates the account if
 * there is none, marks the email verified and sets the session cookie. Covered by lib/auth/auth.test.ts: if
 * better-auth changes that format, the test fails.
 */
export async function draftSignInUrl(input: { email: string; name: string; callbackURL: string; errorCallbackURL: string }) {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = [...bytes].map(b => b.toString(36).padStart(2, "0")).join("").slice(0, 32);
  const ctx = await auth.$context;
  await ctx.internalAdapter.createVerificationValue({
    identifier: `magic-link:${token}`,
    value: JSON.stringify({ type: "magic-link", email: input.email, name: input.name || undefined }),
    expiresAt: new Date(Date.now() + 5 * 60_000),
  });
  const params = new URLSearchParams({ token, callbackURL: input.callbackURL, errorCallbackURL: input.errorCallbackURL });
  return `/api/auth/magic-link/verify?${params}`;
}
