import Link from "@/components/public/link";
import { ArrowUpRight } from "lucide-react";
export function JobsHeading() { return (
  <div className="container relative z-[1] max-w-6xl pb-7 pt-28 sm:pb-9 sm:pt-36">
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className="inline-flex items-center gap-2 rounded-full border border-peach-300/70 bg-surface/80 px-3.5 py-1.5 text-xs font-medium text-warm-gray-600"><span aria-hidden="true" className="size-2 rounded-full bg-sun" />The UGC job board</p>
        <h1 className="mb-3 mt-4 text-[clamp(2.5rem,6vw,4.25rem)] leading-[1] tracking-[-0.02em]">Good briefs. <em className="gradient-text">Great opportunities.</em></h1>
        <p className="max-w-xl text-base text-warm-gray-600 sm:text-lg">Find your next UGC gig. The details up front, the full brief one tap away.</p>
      </div>
      <Link prefetch={false} href="/post-job" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-peach-300/70 bg-surface/85 px-5 text-sm font-medium text-warm-gray-800 hover:bg-peach-100">Post a free job<ArrowUpRight size={16} aria-hidden="true" /></Link>
    </div>
  </div>
); }
