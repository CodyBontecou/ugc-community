import { BrandLink } from "@/components/brand-link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy — ugc.community",
  description: "How ugc.community handles job listings, creator profiles, applications, accounts, and analytics.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-peach-100 px-4 py-8 sm:px-6 sm:py-20">
      <article className="mx-auto max-w-3xl rounded-3xl border border-warm-gray-100 bg-surface p-5 sm:p-8 md:p-12">
        <BrandLink />
        <h1 className="mt-8 text-4xl sm:text-5xl text-warm-gray-900">Privacy</h1>
        <p className="mt-3 text-sm text-warm-gray-600">Last updated December 4, 2026</p>
        <div className="mt-10 space-y-8 leading-7 text-warm-gray-600">
          <section><h2 className="text-2xl text-warm-gray-900">Job listings</h2><p className="mt-3">Job submissions include the terms you provide and our review decisions. Your contact email is used for submission administration and is not displayed in the public listing. Posting a job requires an account. We associate submissions with your account and use it to enforce daily submission limits. For corrections or removal requests, email cody@isolated.tech with the listing link.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Accounts</h2><p className="mt-3">When you create an account or submit creator details, ugc.community processes your account information to provide sign-in, creator profiles, job applications, and administrative support.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Creator profiles and job applications</h2><p className="mt-3">Saving a quick-apply profile creates a page accessible to anyone with its link, containing the name, bio, location, availability, and social or portfolio links you choose to provide. Your email address is not shown on that profile page. That page is hidden from search engines unless you choose to list your profile in the UGC creator directory. If you do, the same details appear on a public page at ugc.community/ugc-creators that search engines can index; turning the option off removes the page from the directory and our sitemap right away, though search engines may take a few weeks to drop it. When you confirm an email application, we share your profile, application message, and reply email with the listed employer through our email provider. We retain an application snapshot and sending status for your application history and safe retries. Editing your profile affects future applications; it does not change an application already submitted or recall an employer’s email. For profile or application removal requests, contact cody@isolated.tech.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Legacy account records</h2><p className="mt-3">Earlier versions of ugc.community offered hosted portfolios and connected-platform features. Existing files and account activity records may remain stored after those features are retired. Contact cody@isolated.tech for questions about earlier records or to request removal.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Analytics and referral measurement</h2><p className="mt-3">Analytics is optional and starts only when you choose Allow analytics. We measure browser performance (loading time, responsiveness and layout stability), page views, viewable listing impressions, coarse referral sources and device groups, time on visible pages, scroll milestones, job brief opens, application clicks, form starts and errors, and completed profile saves, applications, and job submissions. A random anonymous session cookie expires after 30 minutes without measured activity. Your consent preference is stored in this browser. Analytics events do not contain account IDs, email addresses, IP addresses, form text, search terms, complete referral URLs, or profile share links. We retain activity events for 90 days. Sitewide reports are restricted to administrators. Job posters can view aggregate activity for postings submitted from their own account. Do Not Track and Global Privacy Control disable analytics. Use Analytics preferences on this page to change your choice; declining stops collection and clears the anonymous session cookie. Previously collected anonymous events expire under the retention policy. External application clicks do not tell us whether an application was completed.</p><p className="mt-3">Design tests: if you allow analytics, we may show you one of two site designs, chosen at random, to learn which works better. Your design is stored in this browser and in a cookie named ugc_exp so it stays the same on later visits, and your analytics events record which design you saw. Without analytics consent you always see the standard design. Declining or withdrawing consent clears the stored design and the cookie.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Forms and service providers</h2><p className="mt-3">Contact submissions and support messages are used to deliver and respond to the request. Hosting, database, file-storage, email, security, and analytics providers process information as needed to operate the service. ugc.community does not sell creator profile content as an advertising profile.</p></section>
          <section><h2 className="text-2xl text-warm-gray-900">Contact</h2><p className="mt-3">Questions or account requests can be sent to <a className="text-rose-deep hover:underline" href="mailto:cody@isolated.tech">cody@isolated.tech</a>.</p></section>
        </div>
      </article>
    </main>
  );
}
