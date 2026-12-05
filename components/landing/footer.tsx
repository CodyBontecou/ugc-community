import Link from "@/components/public/link";
import { BrandLink } from "@/components/brand-link";
import { ThemeSwitch } from "@/components/theme-switch";

export function Footer() {
  return (
    <footer className="relative z-[1] bg-night pt-16 pb-32 text-night-fg md:pb-16">
      <div className="container">
        <div className="mb-12">
          <BrandLink light iconSize={36} className="mb-6" />
          <p className="text-sm leading-relaxed max-w-[280px] mb-6">
            Find your next UGC opportunity. Reviewed briefs posted by brands, in one place.
          </p>
          <nav aria-label="Site information" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <Link prefetch={false} href="/jobs" className="hover:text-white">Browse jobs</Link>
            <Link prefetch={false} href="/ugc-jobs" className="hover:text-white">Jobs by category</Link>
            <a href="/jobs.rss" className="hover:text-white">RSS feed</a>
            <Link prefetch={false} href="/tutorials" className="hover:text-white">Creator guides</Link>
            <Link prefetch={false} href="/post-job" className="hover:text-white">Post a job</Link>
            <Link prefetch={false} href="/#faq" className="hover:text-white">FAQ</Link>
            <Link prefetch={false} href="/about" className="hover:text-white">About</Link>
            <Link prefetch={false} href="/contact" className="hover:text-white">Contact</Link>
            <Link prefetch={false} href="/docs" className="hover:text-white">Developers</Link>
            <Link prefetch={false} href="/guide" className="hover:text-white">Agent guide</Link>
            <Link prefetch={false} href="/privacy" className="hover:text-white">Privacy</Link>
            <Link prefetch={false} href="/terms" className="hover:text-white">Terms</Link>
            <a href="mailto:cody@isolated.tech" className="hover:text-white">Support</a>
          </nav>
        </div>

        <div className="flex flex-col items-center gap-5 pt-8 border-t border-night-line text-center sm:flex-row sm:justify-between sm:text-left">
          <ThemeSwitch />
          <p className="text-sm text-night-muted">
            &copy; {new Date().getFullYear()} ugc.community. Made with love for
            creators.
          </p>
        </div>
      </div>
    </footer>
  );
}
