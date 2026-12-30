import { FormPage } from "@/components/showcase/page-shell";
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Privacy — ugc.community",
  description: "What ugc.community collects, why, who processes it, how long it is kept, and your rights over it.",
  alternates: { canonical: "/privacy" },
};

const EMAIL = "cody@isolated.tech";

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <section id={id} className="scroll-mt-24"><h2 className="text-[18px] font-bold text-warm-gray-900">{title}</h2>{children}</section>;
}
function P({ children }: { children: ReactNode }) {
  return <p className="mt-3">{children}</p>;
}
function List({ children }: { children: ReactNode }) {
  return <ul className="mt-3 list-disc space-y-2 pl-5">{children}</ul>;
}
function Mail() {
  return <a className="text-warm-gray-900 underline underline-offset-2" href={`mailto:${EMAIL}`}>{EMAIL}</a>;
}

export default function PrivacyPage() {
  return (
    <FormPage><main className="px-4 pt-6 sm:px-6">
      <article className="mx-auto max-w-3xl">
        <h1 className="text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em] text-warm-gray-900">Privacy</h1>
        <p className="mt-3 text-sm text-warm-gray-600">Last updated December 30, 2026</p>
        <div className="mt-10 space-y-8 leading-7 text-warm-gray-600">
          <Section title="Who we are">
            <P>Cody Bontecou operates ugc.community and decides how the personal information described here is used. For any privacy question or request, email <Mail />.</P>
            <P>We do not sell your personal information, and we do not share it for cross-context behavioral advertising. ugc.community shows no third-party ads.</P>
          </Section>

          <Section title="Accounts and sign-in">
            <P>To create an account you sign in with an emailed sign-in link, or with Google, Apple or LinkedIn. We store your email address, your name, and, if you use Google or LinkedIn, the profile picture they provide, plus any username, display name, bio or website you add. A sign-in cookie keeps you signed in. We use this information to provide your account, creator profile, applications and job postings, and to give support.</P>
            <P>Legal basis (EU and UK): providing the service you asked for.</P>
          </Section>

          <Section title="Job listings">
            <P>Posting a job requires an account. We store the listing terms you submit, your contact email, the account that submitted it, and our review notes and decisions. While you fill in the job form, we also save what you have typed to your account as a draft, so it opens on any device; posting the listing deletes the draft&apos;s contents, and a draft nobody edits for 30 days is deleted too. If you leave a draft for a day without posting it, we send you one reminder email with a link back to it and a one-click link that turns these reminders off. We don&apos;t send it to an address that has unsubscribed from our email. Your contact email is used to administer the submission and is not shown in the public listing. We use the account link to enforce daily submission limits.</P>
            <P>Featured listings are paid through Stripe&apos;s checkout page. Stripe receives your email address and your payment details; we never see your card number. We keep the payment reference, amount, featured period and any refund.</P>
            <P>Legal basis (EU and UK): providing the service; for payment records, our legal obligation to keep accounting records.</P>
          </Section>

          <Section title="Creator profiles, pages and applications">
            <P>Saving a quick-apply profile creates a page that anyone with its link can open, showing the name, bio, location, availability and social or portfolio links you choose to provide. Your email address is not shown on it. The page is hidden from search engines unless you list your profile in the UGC creator directory; then the same details appear at ugc.community/ugc-creators, which search engines can index. Turning that option off removes the page from the directory and our sitemap right away, though search engines may take a few weeks to drop it. Media you upload to your creator page is stored with our hosting provider.</P>
            <P>When you confirm an email application, we send your profile, application message and reply email to the employer named in the listing. We keep a copy of each application and its sending status for your application history. Editing your profile affects future applications only; it cannot change or recall an application already sent. Once an employer receives your application, their own privacy practices apply to their copy.</P>
            <P>If you apply without being signed in, we keep what you wrote (your email, name, work link, niches and message) as an unsent draft and email you one link to confirm it. Nothing goes to the employer until you follow that link, which also signs you in and creates your account if you don&apos;t have one. To limit abuse we also keep a one-way hash of your IP address with the draft. Drafts and their IP hashes are deleted 7 days after you write them, whether or not you confirmed.</P>
            <P>Anyone can report a creator page. We store the report reasons and, so each person counts only once, either the reporter&apos;s account or a one-way hash of their IP address (not the address itself). A page reported by three different people is hidden automatically until an administrator reviews it, and administrators are emailed about new reports. The creator is not told who reported them.</P>
            <P>Anyone can report a job listing too. We store the reason, any details you add and, so each person counts only once, either your account or, if you are not signed in, a one-way hash of your IP address. Reports from three different people send a listing back to review, unless it has a paid placement running. Administrators are emailed about a listing&apos;s first report and when it reaches three.</P>
            <P>Legal basis (EU and UK): providing the service you asked for; for reports and moderation, our legitimate interest in keeping the site safe.</P>
          </Section>

          <Section title="Email lists" id="email">
            <P>You can sign up for a weekly email of new jobs, and brands can ask for a weekly list of creators who are open to work. Each list also gets a short monthly note on what changed on the site for creators or for brands (the same updates as our <a href="/changelog" className="underline underline-offset-2">changelog</a>). We send these only to people who ask: signing up with an address you type sends a confirmation link first, and nothing else goes out until you click it. Signed in, you can turn a list on with the address on your account, which is already confirmed. Creating an account, posting a job or applying never signs you up by itself.</P>
            <P>For each sign-up we store the email address, which list, where on the site you signed up, when you confirmed or unsubscribed, a random code for your unsubscribe link, and a record of each weekly email sent to you. If you unsubscribe and tell us why, we keep that answer too. Every email has a one-click unsubscribe link that needs no sign-in, and signed-in members can change lists under Settings, Email preferences. Unsubscribing never stops account emails such as sign-in links and application receipts. The emails are sent through Cloudflare.</P>
            <P>The weekly list for brands includes creators who are listed in the UGC creator directory and share their calendar: their name, headline, niches, location, profile link and the days they marked open that week, all of which their public profile already shows. Booked and away days, and creators&apos; email addresses, are never included. Turning off calendar sharing or leaving the directory keeps a creator out of the next one. The jobs email sometimes spotlights one creator from the directory, only after they agree to it, using their public profile and photo.</P>
            <P>You can also save a search on the job board as a job alert, sent daily or weekly only when a new job matches. It works the same way: nothing is sent until you confirm it from the email we send, unless you&apos;re signed in with that address. For each alert we store the address, the search (words, pay type, category and minimum pay), how often to send it, when it was confirmed and last sent, and how many emails it has sent. Every alert email can be stopped in one click, and the alerts page and Email preferences can stop all of our email to your address at once.</P>
            <P>Creators also get up to two tips about their own account, each sent once: three days after sign-up, a reminder to create a creator profile if there isn&apos;t one yet, and three days after the profile is saved, a reminder to add a photo and portfolio videos if they&apos;re missing. Each has a one-click link that turns them off, and we don&apos;t send them to an address that has unsubscribed from our email.</P>
            <P>We keep an unsubscribed address so that we don&apos;t email it again by mistake; ask us and we will delete it completely. Our analytics records that a sign-up happened and on which part of the site, but never the address.</P>
            <P>Legal basis (EU and UK): your consent, which you can withdraw at any time by unsubscribing.</P>
          </Section>

          <Section title="Automated review">
            <P>Job listings are reviewed by an AI agent built on Claude, by Anthropic. It reads the listing terms and our review notes, checks the brand&apos;s public website and application link, and can publish, reject or close a listing on its own when it is confident. If applications come by email, it receives the address they go to, which is your account email unless you change it. It does not receive your separate contact email, only that address&apos;s domain when we flag it, or your account details. It never rejects or closes a paid Featured listing; those decisions are left to an administrator. An administrator can override any of its decisions. If you think the agent got your listing wrong, email <Mail /> and a person will review it.</P>
            <P>New listings and reported creator pages are also scored by a decision model, Jev by TypeSafe, which we reach through OpenRouter. For a listing it receives what the public listing shows, our review flags and only the domain of the application email. For a reported creator page it receives the page&apos;s visible text and links and the report reasons, but not the reporter&apos;s identity. We store the scores. They are currently used only to measure the model&apos;s accuracy against our other review decisions; nothing is published, rejected or hidden because of a score.</P>
            <P>Legal basis (EU and UK): our legitimate interest in reviewing listings and reports quickly and accurately.</P>
          </Section>

          <Section title="Analytics">
            <P>We measure how the site is used so we can improve it. If you visit from the European Economic Area, the United Kingdom or Switzerland, this analytics is optional and starts only when you choose Allow analytics. Everywhere else it is on by default, and you can turn it off at any time: choose No thanks under Analytics preferences on this page, or turn on Do Not Track or Global Privacy Control in your browser, which we treat as an opt-out. To decide which rule applies, the site asks our server once per browser tab, and the server reads your country from our hosting provider. Neither your country nor your IP address is stored in our analytics.</P>
            <P>We measure browser performance (loading time, responsiveness and layout stability), page views, viewable listing impressions, coarse referral sources (such as Google, ChatGPT or which of our emails a link was in, never who it was sent to) and device groups, time on visible pages, scroll milestones, job brief opens, application clicks, form starts and errors, and completed profile saves, applications, job submissions and email list sign-ups (with the part of the site they came from, not the address). Events are grouped by a random session ID in a cookie that expires after 30 minutes without activity. They are not linked to your account and do not contain email addresses, IP addresses, form text, search terms, complete referral URLs or profile share links. Clicking an external application link does not tell us whether you completed the application.</P>
            <P>We keep analytics events for 90 days. Sitewide reports are only for administrators. Job posters can see aggregate activity for the listings they submitted. Turning analytics off stops collection and clears the session cookie; events already collected expire after 90 days.</P>
            <P>Page tests: while analytics is on for you (by default outside the European Economic Area, the United Kingdom and Switzerland, or because you chose Allow analytics), we may show you one of two versions of a page, chosen at random, to learn which works better. Your version is stored in this browser and in a cookie named ugc_exp so it stays the same on later visits, and your analytics events record which version you saw. While analytics is off, or with Do Not Track or Global Privacy Control on, you always see the standard version. Turning analytics off clears the stored version and the cookie.</P>
            <P>Visit counts: separately from the analytics above, every page loads Cloudflare Web Analytics, which counts page views, referring sites, browsers, countries and page-load performance in aggregate. It sets no cookies, does not use local storage, and does not fingerprint your browser or track you across sites, so it runs whatever your analytics choice.</P>
            <P>Legal basis (EU and UK): your consent. Elsewhere: our legitimate interest in understanding and improving the site.</P>
          </Section>

          <Section title="Security and request logs">
            <P>Like any website, our hosting provider handles your IP address and browser details to deliver pages, stop abuse and keep short-lived request logs. We use your IP address briefly to limit how often a single connection can call our APIs. When you sign in, we store your browser details with that sign-in session, but not your IP address. When you report a creator page, something on it or a job listing without signing in, or apply to a job without signing in, we store only a one-way hash of your IP address. Otherwise we do not store it in our own database.</P>
            <P>Legal basis (EU and UK): our legitimate interest in running a secure service.</P>
          </Section>

          <Section title="Cookies and browser storage">
            <List>
              <li><strong>Sign-in cookies</strong> keep you signed in. They are needed for accounts to work.</li>
              <li><strong>ugc_analytics_session</strong> groups analytics events for one visit and expires after 30 minutes without activity. It is set only when analytics is on.</li>
              <li><strong>ugc_exp</strong> keeps your page-test version, and is set only while analytics is on.</li>
              <li><strong>ugc_region</strong> records only that analytics is on by default where you are, so a page test can start on your first page. It is set during a page test, never in the European Economic Area, the United Kingdom or Switzerland or with Do Not Track or Global Privacy Control, and expires after a day. It does not contain your country.</li>
              <li><strong>Browser storage</strong> remembers your analytics choice, your theme, your page-test version and, for the current tab only, whether the opt-in rule applies and your coarse referral source.</li>
            </List>
          </Section>

          <Section title="Service providers">
            <P>These companies process information for us, under their own data-protection terms, only to run the service:</P>
            <List>
              <li><strong>Cloudflare</strong>: hosting, database, file storage, email sending, security and Web Analytics.</li>
              <li><strong>Stripe</strong>: payments for featured listings.</li>
              <li><strong>Google</strong>, <strong>Apple</strong> and <strong>LinkedIn</strong>: sign-in, only if you choose to sign in with them.</li>
              <li><strong>Anthropic</strong>: the AI agent that reviews job listings.</li>
              <li><strong>OpenRouter</strong> and <strong>TypeSafe</strong>: scoring of listings and reported pages.</li>
              <li><strong>logo.dev</strong>: the TikTok, Instagram and YouTube logos next to creators. Your browser loads them from logo.dev, which receives the ordinary request information browsers send (such as your IP address, and that the request came from ugc.community, not which page).</li>
            </List>
            <P>Apart from these providers, we share your information only with the employers you apply to, in the public pages you choose to publish, or when the law requires it.</P>
          </Section>

          <Section title="Where information is processed">
            <P>Our providers process information in the United States and other countries. If you are in the EU, the UK or Switzerland, your information may therefore be transferred outside your country, under the safeguards in those providers&apos; data-protection terms.</P>
          </Section>

          <Section title="How long we keep information">
            <List>
              <li>Analytics events: 90 days.</li>
              <li>Accounts, creator profiles and creator pages: while your account exists. Ask us and we will delete them.</li>
              <li>Job listings and review records: kept after a listing closes, so we can handle disputes and repeat submissions, until you ask us to delete them.</li>
              <li>Applications: kept for your application history until you ask us to delete them. Employers keep their own copy.</li>
              <li>Unconfirmed application drafts (signed-out quick apply), with their IP hash: deleted 7 days after they were written.</li>
              <li>Payment records: as long as accounting and tax law requires.</li>
              <li>Automated review scores: as long as the listing or report they belong to.</li>
            </List>
          </Section>

          <Section title="Your rights">
            <P>You can ask us to give you a copy of your personal information, correct it, delete it, or send it to you in a portable format. You can also object to or ask us to limit how we use it, and withdraw consent at any time without affecting what happened before. To make a request, email <Mail /> from the address on your account, or with enough detail for us to find the records. We may need to confirm it is you. We answer within the time the law allows, which is one month for requests under EU or UK law.</P>
            <P>If you are in the EU, the UK or Switzerland, you can also complain to your data-protection authority. If you live in a US state with a privacy law, you have the rights that law gives you, and we will not treat you differently for using them.</P>
          </Section>

          <Section title="Children">
            <P>ugc.community is for people aged 18 and over. It is not intended for anyone younger, and we do not knowingly collect their information. If you believe a child has given us information, email <Mail /> and we will delete it.</P>
          </Section>

          <Section title="Legacy account records">
            <P>Earlier versions of ugc.community offered hosted portfolios and connected-platform features. Files and account activity records from those features may still be stored. Email <Mail /> with questions about earlier records or to have them removed.</P>
          </Section>

          <Section title="Changes to this policy">
            <P>When we change this policy, we update the date at the top of this page.</P>
          </Section>

          <Section title="Contact">
            <P>Questions or requests: <Mail />.</P>
          </Section>
        </div>
      </article>
    </main></FormPage>
  );
}
