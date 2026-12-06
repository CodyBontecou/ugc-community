import { BrandLink } from "@/components/brand-link";
import Link from "@/components/public/link";
import { BriefcaseBusiness, Plus, UserRound } from "lucide-react";

// Server-rendered; the public Worker renders it as static HTML.
export function NavbarView({ account }: { account: import("react").ReactNode }) {
  return (
    <>
      <nav
        aria-label="Main"
        className="fixed top-0 left-0 right-0 z-[100] pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 backdrop-blur-[12px] bg-cream/70"
      >
        <div className="container flex items-center justify-between gap-3">
          <div className="min-w-0 md:flex-1">
            <BrandLink className="[&>span]:hidden min-[380px]:[&>span]:inline" />
          </div>

          <div className="hidden md:flex gap-6 lg:gap-9">
            <Link prefetch={false} href="/jobs" className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-warm-gray-600 hover:text-warm-gray-900">
              Jobs
            </Link>
            <Link prefetch={false} href="/post-job" className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-warm-gray-600 hover:text-warm-gray-900">
              Post a free job
            </Link>
            <Link prefetch={false} href="/apply-profile" className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-warm-gray-600 hover:text-warm-gray-900">
              Quick-apply profile
            </Link>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 md:flex-1 md:gap-3">
            {account}
            <Link prefetch={false} href="/jobs" className="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full primary-action px-4 py-2 text-sm font-semibold hover:opacity-90 sm:px-5 shadow-[0_8px_24px_rgba(255,107,149,0.25)]">
              Browse jobs
            </Link>
          </div>
        </div>
      </nav>

      {/* Phone tab bar: the three things people come here to do. */}
      <nav aria-label="Quick links" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-[100] flex items-center gap-1.5 rounded-[22px] bg-night/95 p-1.5 dark:ring-1 dark:ring-white/10 shadow-[0_18px_40px_rgba(26,22,20,0.25)] md:hidden">
        <Link prefetch={false} href="/jobs" className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-sm font-medium text-night-bright hover:bg-white/10">
          <BriefcaseBusiness size={16} aria-hidden="true" />Jobs
        </Link>
        <Link prefetch={false} href="/apply-profile" className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-sm font-medium text-night-bright hover:bg-white/10">
          <UserRound size={16} aria-hidden="true" />Profile
        </Link>
        <Link prefetch={false} href="/post-job" className="primary-action flex min-h-12 flex-[1.3] items-center justify-center gap-1.5 rounded-2xl text-sm font-semibold">
          <Plus size={16} aria-hidden="true" />Post a job
        </Link>
      </nav>
    </>
  );
}
