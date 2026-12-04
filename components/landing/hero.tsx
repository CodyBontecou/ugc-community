import Link from "@/components/public/link";
import { ArrowDown, Check } from "lucide-react";

// Static, server-rendered hero: the public Worker renders it with renderToStaticMarkup.
export function Hero() {
  return (
    <section className="relative z-[1] pb-10 pt-24 sm:pb-14 sm:pt-32">
      <div className="container max-w-6xl">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-14">
          <div className="min-w-0">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-peach-300/70 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-warm-gray-600">
              <span aria-hidden="true" className="size-2 rounded-full bg-sun" />
              The UGC job board · every listing reviewed
            </p>
            <h1 className="mb-4 text-[clamp(2.75rem,7vw,5.25rem)] leading-[0.98] tracking-[-0.02em]">
              Find your next <em className="gradient-text">UGC job.</em>
            </h1>
            <p className="mb-7 max-w-xl text-base text-warm-gray-600 sm:text-lg">
              Briefs posted by brands and gathered from across the web, each one reviewed before it reaches the feed. Compare pay, then apply in a couple of taps.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="#jobs" className="primary-action inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-7 text-base font-semibold shadow-glow-hover">
                Browse open jobs<ArrowDown size={17} aria-hidden="true" />
              </a>
              <Link prefetch={false} href="/apply-profile" className="inline-flex min-h-13 items-center justify-center rounded-full border border-warm-gray-200 bg-white/85 px-6 text-base font-medium text-warm-gray-800 hover:bg-peach-100">
                Make a quick-apply profile
              </Link>
            </div>
          </div>

          {/* Decorative collage; the copy above carries the message. */}
          <div aria-hidden="true" className="relative mx-auto w-full max-w-[440px]">
            {/* Phone: one wide photo with stickers. */}
            <div className="relative lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
              <img src="/images/landing/creator-ring-light-wide.webp" alt="" width={780} height={420} fetchPriority="high" className="h-52 w-full rounded-[26px] border-4 border-white object-cover shadow-[0_18px_40px_rgba(184,67,46,0.16)] sm:h-64" />
              <span className="absolute left-4 top-4 rounded-full bg-white px-3 py-1 text-xs font-semibold text-rose-deep">● REC</span>
              <span className="absolute -bottom-3 right-3 inline-flex rotate-3 items-center gap-1.5 rounded-2xl bg-warm-gray-900 px-3.5 py-2 text-[13px] font-medium text-white"><Check size={14} />Reviewed before it’s live</span>
            </div>
            {/* Desktop: layered photos and a featured card. */}
            <div className="relative hidden h-[500px] lg:block">
              {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
              <img src="/images/landing/creator-vanity.webp" alt="" width={660} height={840} fetchPriority="high" className="absolute right-0 top-0 h-[420px] w-[330px] rounded-[36px] border-[6px] border-white object-cover shadow-[0_30px_60px_rgba(184,67,46,0.22)]" />
              {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
              <img src="/images/landing/creator-ring-light.webp" alt="" width={440} height={330} className="absolute left-0 top-9 h-[150px] w-[200px] -rotate-[5deg] rounded-[26px] border-[5px] border-white object-cover shadow-[0_20px_40px_rgba(184,67,46,0.18)]" />
              <span className="absolute right-[290px] top-3.5 -rotate-[4deg] rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-rose-deep shadow-md">● REC</span>
              <div className="sunset-ring absolute left-0 right-[120px] top-[300px] -rotate-3 rounded-3xl p-5 shadow-[0_30px_60px_rgba(255,122,104,0.22)]">
                <span className="sunset-badge inline-block rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">Featured</span>
                <p className="mt-2.5 text-xs text-warm-gray-600">Example listing</p>
                <p className="mt-1 mb-2.5 text-[17px] font-semibold leading-snug text-warm-gray-900">Morning skincare routine, 3 short videos</p>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-[family-name:var(--font-display)] text-[28px] leading-none text-warm-gray-900">$450 <span className="font-[family-name:var(--font-body)] text-[13px] text-warm-gray-600">flat</span></p>
                  <span className="primary-action rounded-full px-4 py-2 text-[13px] font-semibold">Quick apply</span>
                </div>
              </div>
              <span className="absolute -right-4 top-10 inline-flex rotate-[5deg] items-center gap-1.5 rounded-[18px] bg-warm-gray-900 px-4 py-3 text-sm font-medium text-white shadow-[0_16px_30px_rgba(26,22,20,0.25)]"><Check size={15} />Reviewed before it’s live</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
