import type { ReactNode } from "react";
import Link from "next/link";
import { SitePage } from "@/components/showcase/page-shell";
import { informationPages } from "@/lib/agent-content/pages";

/** About, contact, docs and the agent guide: a reading column in the rail layout. */
export function InformationPage({ name, children }: { name: keyof typeof informationPages; children?: ReactNode }) {
  const page = informationPages[name];
  return <SitePage><main className="pt-6"><article className="mx-auto max-w-3xl">
    <h1 className="break-words text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em] text-warm-gray-900">{page.title}</h1>
    <div className="mt-10 space-y-8 text-[15px] leading-7 text-warm-gray-600 [overflow-wrap:anywhere]">{page.sections.map(section => <section key={section.heading}><h2 className="text-[18px] font-bold text-warm-gray-900">{section.heading}</h2><p className="mt-3">{section.text}</p></section>)}</div>
    <nav aria-label="Related resources" className="mt-10 flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-warm-gray-900 underline-offset-4 [&_a:hover]:underline"><Link href="/jobs">Browse jobs</Link><Link href="/post-job">Post a job</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><a href="mailto:cody@isolated.tech">Email support</a></nav>
    {children}
  </article></main></SitePage>;
}
