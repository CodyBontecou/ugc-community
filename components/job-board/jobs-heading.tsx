import Link from "@/components/public/link";
export function JobsHeading() { return (
  <div className="relative z-[1] border-b border-field-line bg-cream pt-14 md:pt-16">
    <div aria-hidden="true" className="h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)]" />
    <div className="mx-auto flex max-w-[1200px] flex-wrap items-end justify-between gap-5 px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
      <div>
        <h1 className="mb-2 text-[clamp(2.25rem,5vw,3rem)] leading-[1.05] tracking-[-0.045em]">Open <span className="gradient-text">UGC jobs.</span></h1>
        <p className="max-w-xl text-base text-warm-gray-600">The details up front, the full brief one click away. Every listing reviewed.</p>
      </div>
      <Link prefetch={false} href="/post-job" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium text-warm-gray-900">Post a free job <span aria-hidden="true">→</span></Link>
    </div>
  </div>
); }
