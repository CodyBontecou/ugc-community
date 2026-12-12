// Turnstile constants shared by the browser (./enhance.ts) and the server (./turnstile.ts). Public values only.
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGstyCQHfcdeSq4p";
/** Cloudflare's published test site key that always passes, for every host but production. */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_FIELD = "cf-turnstile-response";
export const VERIFY_MESSAGE = "We couldn’t check that you’re a person. Reload the page and try again.";
/** The production site key only works on ugc.community; anywhere else (local, staging) uses the test key. */
export const turnstileSiteKey = (hostname: string) => hostname === "ugc.community" ? TURNSTILE_SITE_KEY : TURNSTILE_TEST_SITE_KEY;
