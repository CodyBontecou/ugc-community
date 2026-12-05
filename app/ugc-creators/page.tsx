import type { Metadata } from "next";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { boardBindings } from "@/lib/job-board/access";
import { listPublicCreators } from "@/lib/job-board/profiles";

// The opt-in creator directory. Every creator here chose to be listed and searchable.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const creators = await listPublicCreators((await boardBindings()).JOB_BOARD, 1);
  return {
    title: "UGC creators open to brand work — ugc.community",
    description: "Browse UGC creators who make short-form video for brands. Each profile lists niches, location, availability and work samples.",
    alternates: { canonical: "/ugc-creators" },
    // An empty directory is a thin page; keep it out of search until someone has opted in.
    ...(creators.length ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CreatorsPage() {
  const creators = await listPublicCreators((await boardBindings()).JOB_BOARD);
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-6xl pt-28 pb-20 sm:pt-36">
    <h1 className="mb-4 text-[clamp(2.5rem,6vw,4.25rem)] leading-[1] tracking-[-0.02em]">UGC creators</h1>
    <p className="mb-10 max-w-2xl text-base text-warm-gray-600 sm:text-lg">Creators who make short-form video for brands and chose to list their profile here. Post your brief and they can apply.</p>
    {creators.length === 0
      ? <div className="rounded-[28px] border border-peach-200 bg-surface p-8"><p className="text-warm-gray-700">No creators are listed yet.</p><p className="mt-2 text-sm text-warm-gray-600">Creators can add themselves from their <a href="/apply-profile" className="font-semibold text-clay underline underline-offset-4">quick-apply profile</a>.</p></div>
      : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{creators.map(({ profile, slug }) => <li key={slug}><a href={`/ugc-creators/${slug}`} className="block h-full rounded-3xl border border-peach-200 bg-surface p-6 hover:bg-peach-100/60">
          <h2 className="text-2xl leading-tight">{profile.name}</h2>
          <p className="mt-1.5 text-warm-gray-700">{profile.headline}</p>
          {(profile.location || profile.niches) && <p className="mt-3 text-sm text-warm-gray-600">{[profile.location, profile.niches].filter(Boolean).join(" · ")}</p>}
          {profile.availability && <p className="mt-3 text-sm font-medium text-success">{profile.availability}</p>}
        </a></li>)}</ul>}
    <p className="mt-10 text-sm text-warm-gray-600">Are you a creator? <a href="/apply-profile" className="font-semibold text-clay underline underline-offset-4">Create your profile</a> and choose whether to be listed.</p>
  </main><Footer /></div>;
}
