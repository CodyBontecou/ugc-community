import type { ReactNode } from "react";
import { ThemeSwitch } from "@/components/theme-switch";
import { HeaderAccount } from "@/components/showcase/header-account";

// The page header and the no-rails frame (components/showcase/page-shell.tsx explains both frames). No server-only
// imports here, so client pages can use FormPage too.

const Logo = () => <a href="/" className="inline-flex items-center gap-2 text-[16px] font-bold text-warm-gray-900">
  {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
  <img src="/brand/icon.svg" alt="" width={20} height={20} />ugc.community
</a>;

/** Logo and a few links, the homepage's line under the search bar. Sits at the top of every non-home page. */
export function PageHeader({ wide = false }: { wide?: boolean }) {
  return <header className={`mx-auto flex w-full items-center justify-between gap-4 px-4 py-5 print:hidden sm:px-6 ${wide ? "max-w-[1200px]" : "max-w-5xl"}`}>
    <Logo />
    <nav aria-label="Main" className="flex items-center gap-1 text-[13px] text-warm-gray-600 sm:gap-3">
      <a href="/jobs" className="hidden min-h-11 items-center px-1.5 hover:text-warm-gray-900 sm:inline-flex">Browse jobs</a>
      <a href="/ugc-creators" className="hidden min-h-11 items-center px-1.5 hover:text-warm-gray-900 sm:inline-flex">Creators</a>
      <a href="/advertise" className="hidden min-h-11 items-center px-1.5 hover:text-warm-gray-900 sm:inline-flex">Advertise</a>
      <HeaderAccount />
    </nav>
  </header>;
}

/** Forms and account pages: no rails. `children` is the page body (usually its own <main>). */
export function FormPage({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className="mono-shell flex min-h-dvh flex-col bg-warm-white text-warm-gray-900 print:bg-white">
    <PageHeader wide={wide} />
    <div className="flex-1">{children}</div>
    <SlimFooter wide={wide} />
  </div>;
}

const SLIM_LINKS: [string, string][] = [["/jobs", "Browse jobs"], ["/advertise", "Advertise"], ["/ugc-creators", "Creators"], ["/tutorials", "Guides"], ["/about", "About"], ["/contact", "Contact"], ["/privacy", "Privacy"], ["/terms", "Terms"]];

export function SlimFooter({ wide = false }: { wide?: boolean }) {
  return <footer className={`mx-auto mt-12 flex w-full flex-col gap-4 border-t border-field-line px-4 py-6 text-[12px] text-warm-gray-600 print:hidden sm:px-6 md:flex-row md:items-center md:justify-between ${wide ? "max-w-[1200px]" : "max-w-5xl"}`}>
    <nav aria-label="Site" className="flex flex-wrap gap-x-4 gap-y-1">{SLIM_LINKS.map(([href, label]) => <a key={href} href={href} className="inline-flex min-h-8 items-center hover:text-warm-gray-900">{label}</a>)}</nav>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><span>&copy; {new Date().getFullYear()} ugc.community</span><ThemeSwitch /></div>
  </footer>;
}
