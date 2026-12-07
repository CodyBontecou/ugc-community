"use client";
import { useSession } from "@/lib/auth/client";

export default function HeaderAccountSession() {
  const { data } = useSession();
  return data?.user
    ? <a href="/dashboard" className="inline-flex min-h-9 items-center rounded-[8px] border border-field-line bg-surface px-3 text-warm-gray-900 hover:border-field-line-strong">Dashboard</a>
    : <a href="/sign-in" className="inline-flex min-h-11 items-center px-1.5 text-warm-gray-600 hover:text-warm-gray-900">Log in</a>;
}
