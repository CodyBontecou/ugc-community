import Link from "@/components/public/link";

// Two calls to action under the feed: creators set up quick apply, brands post a brief.
export function AudienceCards() {
  return (
    <section aria-label="Get started" className="relative z-[1] mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-px overflow-hidden rounded-[12px] border border-field-line bg-field-line">
        <div className="sunset-wash p-3 pb-8">
          {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset; the Worker HTML has no image optimizer. */}
          <img src="/images/landing/creators-makeup-review.webp" alt="Two creators filming a makeup review with a phone on a ring light" width={1120} height={500} loading="lazy" decoding="async" className="mb-6 h-44 w-full rounded-[8px] object-cover sm:h-[220px]" />
          <div className="px-2 sm:px-5">
            <p className="mb-4 font-mono text-xs text-[#7A3412] dark:text-[#FFC9A8]">FOR CREATORS</p>
            <h2 className="mb-2 text-2xl tracking-[-0.03em] text-[#1A1614] dark:text-warm-gray-900">Apply in one tap with a quick-apply profile.</h2>
            <p className="mb-6 text-[15px] text-[#625850] dark:text-warm-gray-700">Save your headline, bio and work links once. Send them with any job that accepts email applications.</p>
            <Link prefetch={false} href="/apply-profile" className="inline-flex h-10 items-center rounded-[6px] bg-[#1A1614] px-4 text-sm font-medium text-white hover:bg-[#453D37] dark:bg-[#FBF4EF] dark:text-[#1A1614] dark:hover:bg-[#EADFD7]">Create Your Profile</Link>
          </div>
        </div>
        <div className="bg-surface p-3 pb-8">
          {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
          <img src="/images/landing/phone-tripod-shoot.webp" alt="A phone on a small tripod filming a creator at a table" width={1120} height={500} loading="lazy" decoding="async" className="mb-6 h-44 w-full rounded-[8px] object-cover sm:h-[220px]" />
          <div className="px-2 sm:px-5">
            <p className="mb-4 font-mono text-xs text-warm-gray-600">FOR BRANDS</p>
            <h2 className="mb-2 text-2xl tracking-[-0.03em]">Post a brief in three short steps.</h2>
            <p className="mb-6 text-[15px] text-warm-gray-600">Free to post. We review it, then creators see it in the feed. Feature it to pin it to the top.</p>
            <Link prefetch={false} href="/post-job" className="inline-flex h-10 items-center rounded-[6px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Post a Free Job</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
