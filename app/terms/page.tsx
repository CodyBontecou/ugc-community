import { FormPage } from "@/components/showcase/page-shell";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms — ugc.community",
  description: "Terms for the UGC job board, creator profiles, job applications, and acceptable use on ugc.community.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <FormPage><main className="px-4 pt-6 sm:px-6">
      <article className="mx-auto max-w-3xl">
        <h1 className="text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em] text-warm-gray-900">Terms</h1>
        <p className="mt-3 text-sm text-warm-gray-600">Last updated December 20, 2026</p>
        <div className="mt-10 space-y-8 leading-7 text-warm-gray-600">
          <section><h2 className="text-[18px] font-bold text-warm-gray-900">Job board participation</h2><p className="mt-3">Browsing and job submissions are free during launch. Submissions are reviewed before publication and must state compensation, deliverables, eligibility, usage rights, an application destination, and a closing date. Listings that accept email applications can receive your creator profile and application message through ugc.community after you review and confirm submission. Other listings link to the original application destination. Sending status confirms acceptance by our email provider, not inbox delivery or an employer response. Employers manage applications and hiring terms; a listing or review does not guarantee acceptance, payment, or employer legitimacy. Report incorrect or expired listings to cody@isolated.tech.</p></section>
          <section><h2 className="text-[18px] font-bold text-warm-gray-900">Your account and content</h2><p className="mt-3">You are responsible for account activity and for having the rights needed to upload, display, or link creator content. You keep ownership of your content and grant ugc.community the permission needed to host, format, display, and deliver creator profiles and applications you choose to share.</p></section>

          <section><h2 className="text-[18px] font-bold text-warm-gray-900">Acceptable use</h2><p className="mt-3">Do not upload unlawful, deceptive, infringing, abusive, malicious, or privacy-invasive content; impersonate another creator; interfere with the service; or use automated access in a way that harms other users or the platform. Automated access should use the public API, MCP server, or RSS feed described in the <a className="text-warm-gray-900 underline underline-offset-2" href="/docs">developer docs</a>; pages are rate limited. If you republish listings, link each one to its ugc.community job page and name ugc.community as the source. Do not collect or republish creator profiles in bulk.</p></section>
          <section><h2 className="text-[18px] font-bold text-warm-gray-900">Availability and enforcement</h2><p className="mt-3">Features can change as the job board evolves. Accounts or listings may be limited or removed for security issues, policy violations, legal requirements, or conduct that risks creators, brands, or the service.</p></section>
          <section><h2 className="text-[18px] font-bold text-warm-gray-900">Contact</h2><p className="mt-3">Questions about these terms can be sent to <a className="text-warm-gray-900 underline underline-offset-2" href="mailto:cody@isolated.tech">cody@isolated.tech</a>.</p></section>
        </div>
      </article>
    </main></FormPage>
  );
}
