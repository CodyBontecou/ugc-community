"use client";
import { useSession } from "@/lib/auth/client";
import { accountLabel } from "@/lib/auth/account-label";

const LOG_IN = <a href="/sign-in" className="inline-flex min-h-11 items-center px-1.5 text-warm-gray-600 hover:text-warm-gray-900">Log in</a>;

/** The signed-in user's name, linking to their dashboard; "Log in" for signed-out visitors. */
export default function HeaderAccountSession() {
  const { data, isPending } = useSession();
  // Hold the space while the session loads, so signed-in visitors don't see "Log in" flash first.
  if (isPending) return <span aria-hidden="true" className="inline-flex min-h-11 w-16" />;
  if (!data?.user) return LOG_IN;
  return <a href="/dashboard" aria-label="Open your dashboard" className="inline-flex min-h-9 max-w-[180px] items-center rounded-[8px] border border-field-line bg-surface px-3 text-warm-gray-900 hover:border-field-line-strong"><span className="truncate">{accountLabel(data.user as { displayName?: string | null; name?: string | null })}</span></a>;
}
