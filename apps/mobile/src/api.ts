import * as SecureStore from "expo-secure-store";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import type { AppDashboard, AppMe } from "@site/app-api/contract";

/** The website this build talks to. EXPO_PUBLIC_SITE_URL points a development build at a local or staging site. */
export const SITE = (process.env.EXPO_PUBLIC_SITE_URL || "https://ugc.community").replace(/\/$/, "");
/** Images the API returns as site paths (/company-logos/…, /profile-media/…). */
export const siteUrl = (path: string) => path.startsWith("/") ? `${SITE}${path}` : path;

const TOKEN_KEY = "ugc.session";
let token: string | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status < 500) } } });

/** Reads the saved session before the first screen. An unreadable keychain just means signed out. */
export async function loadSession() { token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null); changed(); }
async function setToken(value: string | null) {
  // If the phone's secure storage fails, the session still works until the app closes; it's never written anywhere else.
  await (value ? SecureStore.setItemAsync(TOKEN_KEY, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }) : SecureStore.deleteItemAsync(TOKEN_KEY))
    .catch(error => console.warn("Couldn’t update the saved session", error));
  token = value;
  // Nothing cached for one account may show for the next.
  queryClient.clear();
  changed();
}
export const useSignedIn = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => token !== null);

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: { error?: string; message?: string; field?: string; retryable?: boolean }) { super(message); }
}
const OFFLINE = "Can’t reach ugc.community. Check your connection and try again.";

async function send(path: string, init: { method?: string; body?: unknown } = {}) {
  const sentWith = token, form = init.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${SITE}${path}`, {
      method: init.method ?? "GET", credentials: "omit",
      headers: { Accept: "application/json", ...(init.body === undefined || form ? {} : { "Content-Type": "application/json" }), ...(sentWith ? { Authorization: `Bearer ${sentWith}` } : {}) },
      body: init.body === undefined ? undefined : form ? init.body as FormData : JSON.stringify(init.body),
    });
  } catch { throw new ApiError(OFFLINE, 0, {}); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    // The session ended elsewhere (expired, signed out, suspended): drop it, unless a newer one replaced it meanwhile.
    if (response.status === 401 && sentWith && token === sentWith) await setToken(null);
    throw new ApiError(body?.error || body?.message || "Something went wrong. Please try again.", response.status, body ?? {});
  }
  return { body, response };
}
/** Reads from the app API (lib/app-api on the site). */
export const read = async <T,>(path: string): Promise<T> => (await send(`/api/app/v1/${path}`)).body as T;
/** Writes go to the same routes the website uses. */
export const write = async <T = unknown,>(path: string, body: unknown, method = "POST"): Promise<T> => (await send(path, { method, body })).body as T;

export const sendCode = (email: string) => write("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
export async function signIn(email: string, otp: string) {
  const { response } = await send("/api/auth/sign-in/email-otp", { method: "POST", body: { email, otp } });
  const next = response.headers.get("set-auth-token");
  if (!next) throw new ApiError("Sign-in didn’t finish. Please try again.", 500, {});
  await setToken(next);
}
export async function signOut() {
  // Signed out on this phone even when the site can't be reached.
  await send("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => {});
  await setToken(null);
}

export const useMe = () => { const signedIn = useSignedIn(); return useQuery({ queryKey: ["me"], queryFn: () => read<AppMe>("me"), enabled: signedIn }); };
export const useDashboard = () => { const signedIn = useSignedIn(); return useQuery({ queryKey: ["dashboard"], queryFn: () => read<AppDashboard>("dashboard"), enabled: signedIn }); };
