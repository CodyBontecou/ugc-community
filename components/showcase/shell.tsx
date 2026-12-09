import type { ReactNode } from "react";
import { Plus, Search } from "lucide-react";

/**
 * The page frame of the feed-first redesign (2026-12-09, canvas "ugc.community — feed-first redesign", full-width
 * variant): no rails, a full-width sticky header, the page below it. The owner picked RemoteOK's model: visitors land on
 * the feed, Featured listings are pinned at its top, and the asks (job alerts, profile, post a job) come once they are
 * on it. Plain markup, so the public Worker can render it: lib/public-site/browser.ts (Worker) and
 * components/showcase/rail-script.tsx (Next) swap "Log in" for the signed-in user's name (lib/public-site/account-link.ts).
 *
 * `sub` is an optional second header row that sticks with it (the homepage's Jobs / Creators tabs and filters).
 * `session` is whether the request carried a session cookie, which is HttpOnly so script can't see it. The Worker knows
 * and passes it (false skips the session lookup); Next pages leave it out and the script always asks.
 */
export function SiteHeader({ sub, session }: { sub?: ReactNode; session?: boolean }) {
  return <header className="sticky top-0 z-30 border-b border-field-line bg-warm-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm print:static">
    <div className="flex min-h-14 items-center gap-3 px-4 sm:min-h-16 sm:gap-6 sm:px-8">
      <a href="/" className="inline-flex shrink-0 items-center gap-2 text-[15px] font-bold text-warm-gray-900">
        {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
        <img src="/brand/icon.svg" alt="" width={22} height={22} />ugc.community
      </a>
      <form action="/jobs" role="search" className="relative hidden max-w-[560px] flex-1 md:block">
        <label><span className="sr-only">Search jobs</span>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-warm-gray-500" />
          <input type="search" name="q" maxLength={100} enterKeyHint="search" autoComplete="off" placeholder={'"TikTok over $20/video"'} className="h-10 w-full rounded-[8px] border border-field-line bg-surface pl-10 pr-3 text-[14px] text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong" />
        </label>
        <button type="submit" className="sr-only">Search</button>
      </form>
      <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-[13px] text-warm-gray-600 sm:gap-4">
        <a href="/jobs" aria-label="Search jobs" className="grid size-11 place-items-center rounded-[8px] hover:text-warm-gray-900 md:hidden"><Search size={18} aria-hidden="true" /></a>
        <a href="/ugc-creators" className="hidden min-h-11 items-center hover:text-warm-gray-900 lg:inline-flex">Creators</a>
        <a href="/tutorials" className="hidden min-h-11 items-center hover:text-warm-gray-900 lg:inline-flex">Tutorials</a>
        <a id="public-account" href="/sign-in" data-session={session === undefined ? undefined : session ? "1" : "0"} className="hidden min-h-11 max-w-[180px] items-center hover:text-warm-gray-900 sm:inline-flex"><span className="truncate">Log in</span></a>
        <a href="/post-job" className="primary-action inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-bold sm:h-10 sm:px-4"><Plus size={15} aria-hidden="true" className="max-sm:hidden" />Post a job</a>
      </nav>
    </div>
    {sub}
  </header>;
}

/** The whole page: the header, then `children`. `sub` goes to the header (see SiteHeader). */
export function Shell({ children, sub, session }: { children: ReactNode; sub?: ReactNode; session?: boolean }) {
  return <div className="mono-shell min-h-screen bg-warm-white text-warm-gray-900">
    <SiteHeader sub={sub} session={session} />
    <main>{children}</main>
  </div>;
}
