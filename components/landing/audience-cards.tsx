import Link from "@/components/public/link";

// Two calls to action under the feed: creators set up quick apply, brands post a brief.
export function AudienceCards() {
  return (
    <section aria-label="Get started" className="relative z-[1] pt-4">
      <div className="container grid max-w-6xl gap-5 md:grid-cols-2">
        <div className="sunset-wash flex flex-col items-start gap-2.5 rounded-[28px] p-3.5 pb-7 sm:p-4 sm:pb-8">
          {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
          <img src="/images/landing/creators-makeup-review.webp" alt="Two creators filming a makeup review with a phone on a ring light" width={1120} height={500} loading="lazy" decoding="async" className="mb-3 h-44 w-full rounded-[20px] border-4 border-white/70 object-cover sm:h-56" />
          <div className="flex w-full flex-1 flex-col items-start gap-2.5 px-3 sm:px-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#7A3412]">For creators</p>
            <h2 className="text-[clamp(1.9rem,3.4vw,2.5rem)] leading-[1.05]">Apply in one tap with a quick-apply profile.</h2>
            <p className="mb-2 text-warm-gray-700">Save your headline, bio and work links once. Send them with any job that accepts email applications.</p>
            <Link prefetch={false} href="/apply-profile" className="mt-auto inline-flex min-h-12 items-center rounded-full bg-warm-gray-900 px-6 font-semibold text-white hover:bg-warm-gray-800">Create your profile</Link>
          </div>
        </div>
        <div className="flex flex-col items-start gap-2.5 rounded-[28px] border border-peach-200 bg-white p-3.5 pb-7 sm:p-4 sm:pb-8">
          {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
          <img src="/images/landing/phone-tripod-shoot.webp" alt="A phone on a small tripod filming a creator at a table" width={1120} height={500} loading="lazy" decoding="async" className="mb-3 h-44 w-full rounded-[20px] object-cover sm:h-56" />
          <div className="flex w-full flex-1 flex-col items-start gap-2.5 px-3 sm:px-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-clay">For brands</p>
            <h2 className="text-[clamp(1.9rem,3.4vw,2.5rem)] leading-[1.05]">Post a brief in three short steps.</h2>
            <p className="mb-2 text-warm-gray-700">Free to post. We review it, then creators see it in the feed. Feature it to pin it to the top.</p>
            <Link prefetch={false} href="/post-job" className="primary-action mt-auto inline-flex min-h-12 items-center rounded-full px-6 font-semibold">Post a free job</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
