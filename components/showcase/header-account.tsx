"use client";
import dynamic from "next/dynamic";

const LOG_IN = <a href="/sign-in" className="inline-flex min-h-11 items-center px-1.5 text-warm-gray-600 hover:text-warm-gray-900">Log in</a>;
// The session check loads after the page; until then (and for signed-out visitors) the header shows "Log in".
const Account = dynamic(() => import("./header-account-session"), { ssr: false, loading: () => LOG_IN });

/** "Log in", or "Dashboard" once a session is found. */
export function HeaderAccount() {
  return <Account />;
}
