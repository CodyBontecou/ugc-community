// Social sign-in providers. Each one is on only when its secrets are set, so the
// sign-in page and better-auth agree on which buttons work.

export type SocialProviderId = "google" | "apple" | "tiktok" | "linkedin";

/** Providers whose email can be trusted to link to an existing account with the same address. */
export const TRUSTED_LINK_PROVIDERS: SocialProviderId[] = ["google", "apple", "linkedin"];

const env = (name: string) => process.env[name] || "";

export function enabledSocialProviders(): SocialProviderId[] {
  const enabled: SocialProviderId[] = [];
  if (env("GOOGLE_CLIENT_ID")) enabled.push("google");
  if (env("APPLE_CLIENT_ID") && env("APPLE_TEAM_ID") && env("APPLE_KEY_ID") && env("APPLE_PRIVATE_KEY")) enabled.push("apple");
  if (env("LINKEDIN_CLIENT_ID") && env("LINKEDIN_CLIENT_SECRET")) enabled.push("linkedin");
  if (env("TIKTOK_CLIENT_KEY") && env("TIKTOK_CLIENT_SECRET")) enabled.push("tiktok");
  return enabled;
}

/**
 * Providers to show as buttons. TikTok stays hidden until its app passes TikTok's
 * review (TIKTOK_PUBLIC=1): before that only sandbox target users can sign in, so the
 * button is shown only with ?tiktok=1, for testing and the review's demo video.
 */
export function visibleSocialProviders(options: { showTikTok?: boolean } = {}): SocialProviderId[] {
  return enabledSocialProviders().filter((p) => p !== "tiktok" || env("TIKTOK_PUBLIC") === "1" || options.showTikTok);
}

// Apple's client secret is a short-lived ES256 JWT signed with the .p8 key. It is
// made on demand (see ensureAppleClientSecret) instead of being stored, so it never
// expires in production. The options object is handed to better-auth and updated in place.
export const appleOptions = {
  clientId: env("APPLE_CLIENT_ID"),
  clientSecret: "",
  appBundleIdentifier: env("APPLE_APP_BUNDLE_IDENTIFIER") || undefined,
  enabled: enabledSocialProviders().includes("apple"),
};

const APPLE_SECRET_LIFETIME_S = 60 * 60 * 24 * 30; // Apple allows up to 6 months
let appleSecretExpiresAt = 0;

export async function ensureAppleClientSecret(now = Date.now()) {
  if (!appleOptions.enabled) return;
  if (appleOptions.clientSecret && now < appleSecretExpiresAt - 60 * 60 * 1000) return;
  const iat = Math.floor(now / 1000);
  appleOptions.clientSecret = await signAppleClientSecret({
    teamId: env("APPLE_TEAM_ID"),
    keyId: env("APPLE_KEY_ID"),
    clientId: appleOptions.clientId,
    privateKey: env("APPLE_PRIVATE_KEY"),
    iat,
  });
  appleSecretExpiresAt = (iat + APPLE_SECRET_LIFETIME_S) * 1000;
}

export async function signAppleClientSecret(input: { teamId: string; keyId: string; clientId: string; privateKey: string; iat: number }) {
  const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const json = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));
  const header = json({ alg: "ES256", kid: input.keyId });
  const payload = json({
    iss: input.teamId,
    iat: input.iat,
    exp: input.iat + APPLE_SECRET_LIFETIME_S,
    aud: "https://appleid.apple.com",
    sub: input.clientId,
  });
  // Secrets stores often flatten newlines; accept the PEM with literal "\n" too.
  const pem = input.privateKey.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  // WebCrypto returns the raw r||s signature, which is what JWS ES256 expects.
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(new Uint8Array(signature))}`;
}

/** better-auth gives accounts without an email (TikTok) an address on this domain. */
export function isPlaceholderEmail(email: string) {
  return /\.placeholder\.invalid$/i.test(email.trim());
}
