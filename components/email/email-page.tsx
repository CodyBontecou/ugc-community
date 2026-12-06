import type { ReactNode } from "react";
import { Check, Mail } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";

/** Shell for the pages the email links and the no-script form land on (redesign canvas: EmailCapture). */
export function EmailPage({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:mt-16" />
    <main className="mx-auto max-w-[640px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">{children}</main><Footer /></div>;
}
export const card = "rounded-[12px] border border-field-line bg-surface p-6 sm:p-8";
export const primary = "primary-action inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] px-5 text-[15px] font-semibold";
export const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
export function DoneIcon({ mail }: { mail?: boolean }) {
  return <span aria-hidden="true" className="mb-5 flex size-12 items-center justify-center rounded-full bg-[linear-gradient(120deg,#FFC65C,#FF9A8B,#FF6B95)] text-[#1A1614]">{mail ? <Mail size={22} strokeWidth={2.2} /> : <Check size={24} strokeWidth={2.4} />}</span>;
}
