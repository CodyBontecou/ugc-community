import Link from "@/components/public/link";
import { ArrowDown } from "lucide-react";

const secondary = "inline-flex min-h-11 items-center justify-center rounded-[6px] border border-field-line bg-surface px-5 text-[15px] font-medium text-warm-gray-900 hover:bg-peach-100";

// Static, server-rendered hero: the public Worker renders it with renderToStaticMarkup.
export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-field-line bg-cream pt-14 md:pt-16">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_320px_at_78%_30%,rgba(255,198,92,0.35),transparent_70%),radial-gradient(520px_300px_at_92%_70%,rgba(255,107,149,0.22),transparent_70%),radial-gradient(480px_260px_at_60%_85%,rgba(255,154,139,0.25),transparent_70%)] dark:opacity-40" />
      <div aria-hidden="true" className="absolute inset-x-0 top-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:top-16" />
      <div className="relative mx-auto flex max-w-[1200px] flex-wrap items-center gap-14 px-4 pb-10 pt-8 sm:px-6 md:pb-[72px] md:pt-[88px]">
        <div className="min-w-0 flex-[999_1_520px]">
          <p className="mb-6 inline-flex h-7 items-center gap-2 rounded-full border border-field-line bg-surface/80 px-3 text-[13px] text-warm-gray-600">
            <span aria-hidden="true" className="size-2 rounded-full bg-[linear-gradient(120deg,#FFC65C,#FF9A8B,#FF6B95)]" />
            The UGC job board · every listing reviewed
          </p>
          <h1 className="mb-5 max-w-[640px] text-[clamp(2.5rem,6vw,4rem)] leading-[1.02] tracking-[-0.045em]">
            Find your next <span className="gradient-text">UGC&nbsp;job.</span>
          </h1>
          <p className="mb-8 max-w-[520px] text-base leading-[1.55] text-warm-gray-600 sm:text-lg">
            Briefs posted directly by brands, each one reviewed before it reaches the feed. Compare pay, then apply in a couple of taps.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <a href="#jobs" className="primary-action inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] px-5 text-base font-semibold tracking-[-0.01em]">
              Browse Open Jobs<ArrowDown size={16} aria-hidden="true" />
            </a>
            <Link prefetch={false} href="/apply-profile" className={secondary}>Make a Quick-Apply Profile</Link>
          </div>
          <p className="mt-5 text-sm text-warm-gray-600">Not ready to apply? <a href="#alerts" className="font-medium text-warm-gray-900 underline decoration-peach-line underline-offset-[3px]">Get new jobs by email every Monday</a></p>
        </div>

        {/* Decorative collage; the copy above carries the message. */}
        <div aria-hidden="true" className="relative w-full min-w-0 flex-[1_1_400px] max-w-[500px]">
          {/* Phone: one wide photo. */}
          <div className="relative lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
            <img src="/images/landing/creator-ring-light-wide.webp" alt="" width={780} height={420} fetchPriority="high" className="h-40 w-full rounded-[12px] object-cover sm:h-64" />
            <Rec className="left-2.5 top-2.5" />
          </div>
          {/* Desktop: two photos with the example listing over them. */}
          <div className="relative hidden h-[580px] lg:block">
            {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
            <img src="/images/landing/creator-vanity.webp" alt="" width={660} height={840} fetchPriority="high" className="absolute right-0 top-0 h-[420px] w-[330px] rounded-[12px] border border-warm-gray-900/5 object-cover shadow-xl" />
            {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
            <img src="/images/landing/creator-ring-light.webp" alt="" width={440} height={330} className="absolute left-0 top-7 h-[150px] w-[200px] rounded-[12px] border-4 border-surface object-cover shadow-lg" />
            <Rec className="left-4 top-11" />
            <div className="sunset-ring absolute bottom-0 left-0 w-[360px] overflow-hidden rounded-[14px] shadow-warm">
              <div className="flex items-center justify-between border-b border-field-line px-[18px] py-3.5">
                <span className="font-mono text-xs text-warm-gray-600">example-listing</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success"><span className="size-[7px] rounded-full bg-[#16A34A]" />Reviewed</span>
              </div>
              <div className="px-[18px] pb-[18px] pt-5">
                <span className="sunset-badge mb-2.5 inline-block rounded-full px-2 py-[3px] text-[11px] font-semibold uppercase tracking-[0.04em]">Featured</span>
                <p className="mb-[18px] text-xl font-semibold leading-[1.3] tracking-[-0.02em] text-warm-gray-900">Morning skincare routine, 3 short videos</p>
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border border-field-line bg-field-line">
                  {[["Pay", "$450 flat", true], ["Type", "Guaranteed cash"], ["Deliverables", "3 × 30s video"], ["Usage", "Paid ads, 90 days"]].map(([term, value, mono]) => <div key={term as string} className="bg-surface px-3 py-2.5"><p className="text-xs text-warm-gray-600">{term}</p><p className={`mt-0.5 text-[15px] font-medium text-warm-gray-900 ${mono ? "font-mono" : ""}`}>{value}</p></div>)}
                </div>
                <div className="mt-4 flex justify-end"><span className="inline-flex h-8 items-center rounded-[6px] bg-ink px-3 text-[13px] font-medium text-on-ink">Quick Apply</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Rec({ className }: { className: string }) {
  return <span className={`absolute inline-flex h-6 items-center gap-1.5 rounded-full bg-white/90 px-2 text-[11px] font-semibold text-[#B42A57] ${className}`}><span className="size-1.5 rounded-full bg-[#E0457B]" />REC</span>;
}
