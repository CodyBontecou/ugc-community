"use client";
import dynamic from "next/dynamic";

// The session check loads after the page; until then the header holds the space, then shows "Log in" or the user's name.
const Account = dynamic(() => import("./header-account-session"), { ssr: false, loading: () => <span className="inline-flex min-h-11 min-w-16 items-center"><noscript><a href="/sign-in" className="px-1.5 text-warm-gray-600 hover:text-warm-gray-900">Log in</a></noscript></span> });

/** "Log in", or the signed-in user's name (linking to the dashboard) once a session is found. */
export function HeaderAccount() {
  return <Account />;
}
