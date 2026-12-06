import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Clock, ChevronLeft, ChevronRight } from "lucide-react";
import {
  getTutorialBySlug,
  getTutorialSlugs,
  getAdjacentTutorials,
  extractHeadings,
} from "@/lib/tutorials";
import { Navbar, Footer } from "@/components/landing";
import { TableOfContents } from "@/components/tutorials/table-of-contents";
import { CodeCopyButtons } from "@/components/tutorials/code-copy-buttons";
import type { Metadata } from "next";
import { EmailSignup } from "@/components/email/email-signup";

const BRAND_GUIDES = new Set(["ugc-job-brief-template"]);

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getTutorialSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const tutorial = getTutorialBySlug(slug);
  if (!tutorial) return {};

  return {
    title: `${tutorial.title} — ugc.community`,
    description: tutorial.description,
    alternates: {
      canonical: `/tutorials/${slug}`,
      ...(tutorial.contentFormat === "markdown" ? { types: { "text/markdown": `/tutorials/${slug}/content.md` } } : {}),
    },
    openGraph: {
      type: "article",
      title: tutorial.title,
      description: tutorial.description,
      url: `/tutorials/${slug}`,
      publishedTime: tutorial.publishedAt,
      modifiedTime: tutorial.updatedAt,
      images: ["/social-preview.png?v=brand-icon"],
    },
    twitter: {
      card: "summary_large_image",
      title: tutorial.title,
      description: tutorial.description,
      images: ["/social-preview.png?v=brand-icon"],
    },
  };
}

export default async function TutorialPage({ params }: PageProps) {
  const { slug } = await params;
  const tutorial = getTutorialBySlug(slug);
  if (!tutorial?.html) notFound();

  const headings = extractHeadings(tutorial.content);
  const { prev, next } = getAdjacentTutorials(slug);
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `https://ugc.community/tutorials/${slug}#article`,
    headline: tutorial.title,
    description: tutorial.description,
    mainEntityOfPage: `https://ugc.community/tutorials/${slug}`,
    datePublished: tutorial.publishedAt,
    dateModified: tutorial.updatedAt,
    ...(tutorial.publishedAt ? { author: { "@type": "Organization", name: "ugc.community", url: "https://ugc.community/about" } } : {}),
    publisher: { "@id": "https://ugc.community/#organization" },
    image: "https://ugc.community/social-preview.png?v=brand-icon",
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-warm-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(article).replace(/</g, "\\u003c") }} />
      <Navbar />
      <div aria-hidden="true" className="mt-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:mt-16" />
      <main>

      <section className="pt-6 pb-16 sm:pt-8 sm:pb-20">
        <div className="container">
          <div className="max-w-5xl mx-auto">
            {/* Back link */}
            <Link
              href="/tutorials"
              className="inline-flex items-center gap-2 text-warm-gray-500 hover:text-warm-gray-900 transition-colors mb-6 text-sm"
            >
              <ArrowLeft size={16} />
              All Tutorials
            </Link>

            <div className="flex gap-10">
              {/* Main content */}
              <article className="flex-1 min-w-0">
                {/* Header */}
                <header className="mb-8 pb-8 border-b border-warm-gray-200">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-xs font-medium text-rose-deep bg-coral/10 px-2.5 py-1 rounded-full">
                      {tutorial.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-warm-gray-500">
                      <Clock size={12} />
                      {tutorial.estimatedReadTime}
                    </span>
                  </div>
                  <h1 className="text-[clamp(2rem,4.5vw,2.75rem)] leading-[1.08] tracking-[-0.04em] text-warm-gray-900 mb-3">
                    {tutorial.title}
                  </h1>
                  <p className="text-lg text-warm-gray-500">
                    {tutorial.description}
                  </p>
                  {tutorial.contentFormat === "markdown" && <p className="mt-4 text-sm text-warm-gray-600">
                    {tutorial.publishedAt && <><Link href="/about" className="underline underline-offset-2">By ugc.community</Link>{" · "}<time dateTime={tutorial.updatedAt || tutorial.publishedAt}>{tutorial.updatedAt ? "Updated" : "Published"} {tutorial.updatedAt || tutorial.publishedAt}</time>{" · "}</>}
                    <a href={`/tutorials/${slug}/content.md`} className="underline underline-offset-2">Read as Markdown</a>
                  </p>}
                </header>

                {/* Tutorial content */}
                <div className="tutorial-prose">
                  {/* Rendered at build time: Workers cannot evaluate MDX at runtime. */}
                  <div dangerouslySetInnerHTML={{ __html: tutorial.html }} />
                  <CodeCopyButtons />
                </div>

                {/* Creator guides end on the Monday jobs sign-up; the brief template is for brands. */}
                {!BRAND_GUIDES.has(slug) && <EmailSignup source="guide" variant="guide" />}

                {/* Prev / Next navigation */}
                <nav className="mt-12 pt-8 border-t border-warm-gray-200 grid grid-cols-2 gap-4">
                  {prev ? (
                    <Link
                      href={`/tutorials/${prev.slug}`}
                      className="group flex flex-col p-4 rounded-[12px] border border-warm-gray-200 hover:border-warm-gray-300 hover:shadow-sm transition-all"
                    >
                      <span className="text-xs text-warm-gray-500 flex items-center gap-1 mb-1">
                        <ChevronLeft size={12} />
                        Previous
                      </span>
                      <span className="text-sm font-medium text-warm-gray-700 group-hover:text-coral transition-colors">
                        {prev.title}
                      </span>
                    </Link>
                  ) : (
                    <div />
                  )}
                  {next ? (
                    <Link
                      href={`/tutorials/${next.slug}`}
                      className="group flex flex-col items-end text-right p-4 rounded-[12px] border border-warm-gray-200 hover:border-warm-gray-300 hover:shadow-sm transition-all"
                    >
                      <span className="text-xs text-warm-gray-500 flex items-center gap-1 mb-1">
                        Next
                        <ChevronRight size={12} />
                      </span>
                      <span className="text-sm font-medium text-warm-gray-700 group-hover:text-coral transition-colors">
                        {next.title}
                      </span>
                    </Link>
                  ) : (
                    <div />
                  )}
                </nav>
              </article>

              {/* Table of contents sidebar (desktop) */}
              <aside className="hidden lg:block w-56 flex-shrink-0">
                <div className="sticky top-32">
                  <TableOfContents headings={headings} />
                </div>
              </aside>
            </div>
          </div>
        </div>
      </section>

      </main>

      <Footer />
    </div>
  );
}
