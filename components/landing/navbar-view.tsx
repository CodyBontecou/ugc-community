import { BrandLink } from "@/components/brand-link";
import Link from "@/components/public/link";
import { Menu, X } from "lucide-react";

const LINKS = [
  { href: "/jobs", label: "Jobs" },
  { href: "/ugc-creators", label: "Creators" },
  { href: "/tutorials", label: "Guides" },
  { href: "/docs", label: "Docs & API" },
];

/** The ink button in the header; the sunset gradient is kept for each page's main action. */
export const inkButton = "inline-flex items-center justify-center whitespace-nowrap rounded-[6px] bg-ink font-medium text-on-ink hover:bg-ink-hover";

// Server-rendered; the public Worker renders it as static HTML, so the phone
// menu is a <details> element that works without JavaScript.
export function NavbarView({ account }: { account: import("react").ReactNode }) {
  return (
    <header className="fixed inset-x-0 top-0 z-[100] border-b border-field-line bg-surface pt-[env(safe-area-inset-top)]">
      <nav aria-label="Main" className="mx-auto flex h-14 max-w-[1200px] items-center gap-6 px-4 sm:px-6 md:h-16">
        <BrandLink iconSize={28} className="text-base tracking-[-0.01em] [&>span]:hidden min-[360px]:[&>span]:inline" />
        <div className="hidden flex-1 gap-1 md:flex">
          {LINKS.map(link => <Link key={link.href} prefetch={false} href={link.href} className="inline-flex min-h-11 items-center rounded-[6px] px-2.5 text-sm text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900">{link.label}</Link>)}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
          {account}
          <Link prefetch={false} href="/post-job" className={`${inkButton} h-9 px-3.5 text-sm max-md:hidden`}>Post a Job</Link>
          <details className="group relative md:hidden">
            <summary className="-mr-2.5 flex size-11 cursor-pointer list-none items-center justify-center rounded-[6px] text-warm-gray-900 hover:bg-peach-100 [&::-webkit-details-marker]:hidden"><span className="sr-only group-open:hidden">Open menu</span><span className="sr-only hidden group-open:inline">Close menu</span><Menu size={20} aria-hidden="true" className="group-open:hidden" /><X size={20} aria-hidden="true" className="hidden group-open:block" /></summary>
            <div className="absolute right-0 top-12 w-[min(18rem,calc(100vw-2rem))] rounded-[12px] border border-field-line bg-surface p-2 shadow-lg">
              {LINKS.map(link => <Link key={link.href} prefetch={false} href={link.href} className="flex min-h-11 items-center rounded-[6px] px-3 text-[15px] text-warm-gray-900 hover:bg-peach-100">{link.label}</Link>)}
              <Link prefetch={false} href="/apply-profile" className="flex min-h-11 items-center rounded-[6px] px-3 text-[15px] text-warm-gray-900 hover:bg-peach-100">Quick-apply profile</Link>
              <Link prefetch={false} href="/post-job" className={`${inkButton} mt-2 h-11 w-full text-[15px]`}>Post a Job</Link>
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
