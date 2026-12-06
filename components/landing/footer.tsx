import Link from "@/components/public/link";
import { BrandLink } from "@/components/brand-link";
import { ThemeSwitch } from "@/components/theme-switch";

const LINKS = [
  ["/jobs", "Browse jobs"], ["/ugc-jobs", "Jobs by category"], ["/ugc-creators", "Creators"], ["/tutorials", "Guides"], ["/post-job", "Post a job"],
  ["/#faq", "FAQ"], ["/about", "About"], ["/contact", "Contact"], ["/docs", "API & MCP"], ["/guide", "Agent guide"],
  ["/privacy", "Privacy"], ["/terms", "Terms"],
];

export function Footer() {
  return (
    <footer className="relative z-[1] border-t border-field-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-[13px] text-warm-gray-600">
          <BrandLink iconSize={20} className="text-[13px] [&>span]:inline" />
          <nav aria-label="Site information" className="flex flex-wrap gap-x-5 sm:gap-y-1">
            {LINKS.map(([href, label]) => <Link key={href} prefetch={false} href={href} className="inline-flex min-h-11 items-center hover:text-warm-gray-900 sm:min-h-8">{label}</Link>)}
            <a href="/jobs.rss" className="inline-flex min-h-11 items-center hover:text-warm-gray-900 sm:min-h-8">RSS feed</a>
            <a href="mailto:cody@isolated.tech" className="inline-flex min-h-11 items-center hover:text-warm-gray-900 sm:min-h-8">Support</a>
          </nav>
        </div>
        <div className="flex flex-col gap-4 border-t border-field-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <ThemeSwitch />
          <p className="text-[13px] text-warm-gray-600">&copy; {new Date().getFullYear()} ugc.community. Made with love for creators.</p>
        </div>
      </div>
    </footer>
  );
}
