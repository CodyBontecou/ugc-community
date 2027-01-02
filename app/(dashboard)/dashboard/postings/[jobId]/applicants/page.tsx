import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ChevronLeft, Eye, ExternalLink, Mail } from "lucide-react";
import { getServerSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/admin";
import { recordOutcome } from "@/lib/analytics/server";
import { boardBindings } from "@/lib/job-board/access";
import { APPLICANT_STATUSES, APPLICANT_STATUS_LABELS, inboxJob, isApplicantStatus, isPoster, listApplicants, markApplicantsViewed, type Applicant } from "@/lib/job-board/applicant-inbox";
import { APPLICANT_SEEN_NOTICE } from "@/lib/job-board/applicant-inbox-terms";
import { listingOffer } from "@/lib/job-board/listing-offer";
import { ApplicantsOffer } from "@/components/job-board/listing-offer";
import { ApplicantStatusControl } from "@/components/job-board/applicant-status";
import { CreatorAvatar } from "@/components/job-board/creator-identity";
export const dynamic = "force-dynamic";
export const metadata = { title: "Applicants — ugc.community", robots: { index: false, follow: false } };

const card = "rounded-[12px] border border-field-line bg-surface";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value));

/** The quick-apply applications a listing got, for the account that posted it (docs/job-board.md, "Applicant inbox"). */
export default async function ApplicantsPage({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ status?: string }> }) {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  const { jobId } = await params, { status } = await searchParams;
  const db = (await boardBindings()).JOB_BOARD;
  const viewer = { id: session.user.id, admin: isAdmin(session.user.email) };
  const job = await inboxJob(db, jobId, viewer);
  if (!job) notFound();
  const filter = isApplicantStatus(status) ? status : "all";
  const { applicants, counts } = await listApplicants(db, job.id);
  // Only the brand's own first look counts toward inbox use; an admin checking the page doesn't.
  if (isPoster(job, viewer) && await markApplicantsViewed(db, job.id)) {
    await recordOutcome(new Request("https://ugc.community/dashboard/postings", { headers: await headers() }), "applicants_viewed", "/dashboard/postings/:id/applicants", { jobId: job.id });
  }
  const offer = isPoster(job, viewer) && counts.all ? await listingOffer(db, job.id, viewer.id).catch(error => { console.error("Loading the Featured offer failed", error); return null; }) : null;
  const offered = offer?.kind === "feature" && !offer.full ? offer : null;
  const shown = filter === "all" ? applicants : applicants.filter(applicant => applicant.status === filter);
  const tabs = [["all", "All"] as const, ...APPLICANT_STATUSES.map(key => [key, APPLICANT_STATUS_LABELS[key]] as const)];
  const base = `/dashboard/postings/${encodeURIComponent(job.id)}/applicants`;
  return <div className="min-w-0">
    <Link href={`/dashboard/postings?job=${encodeURIComponent(job.id)}`} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ChevronLeft size={16} aria-hidden="true" />Back to the listing</Link>
    <div className={`mb-6 mt-2 min-w-0 ${offered ? "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,452px)] lg:items-end lg:gap-8" : ""}`}>
      <div className="min-w-0"><h1 data-testid="applicants-heading" className="mb-1.5 break-words text-[34px] leading-[1.05] tracking-[-0.035em]">Applicants</h1>
      <p className="max-w-[640px] break-words text-sm text-warm-gray-600">{job.title} · {job.company}. Each application also went to your application email; reply there or from here.{isPoster(job, viewer) ? "" : " You’re viewing this as an admin; only the poster can sort applicants."}</p></div>
      {offered && <div className="-mt-12 max-lg:hidden"><ApplicantsOffer jobId={job.id} cents={offered.cents} /></div>}
    </div>
    {counts.all === 0 ? <section className={`${card} p-7`}>
      <h2 className="mb-1.5 text-xl">No applications yet</h2>
      <p className="text-sm text-warm-gray-600">Creators who quick apply to this listing show up here, and in your inbox by email. Listings that send creators to your own site get their applications there.</p>
    </section> : <>
      <p data-testid="applicants-seen-notice" className={`${card} mb-4 flex gap-2.5 px-[18px] py-3.5 text-sm text-warm-gray-900`}><Eye size={18} aria-hidden="true" className="mt-px shrink-0" />{APPLICANT_SEEN_NOTICE}</p>
      <nav aria-label="Filter applicants by status" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map(([key, label]) => <Link key={key} data-testid={`applicants-tab-${key}`} href={key === "all" ? base : `${base}?status=${key}`} aria-current={filter === key ? "page" : undefined}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-700 hover:bg-peach-100 aria-[current=page]:border-ink aria-[current=page]:text-warm-gray-900">
          {label}<span data-testid={`applicants-count-${key}`} className="font-mono font-normal text-warm-gray-500">{counts[key]}</span></Link>)}
      </nav>
      {shown.length === 0 ? <p className={`${card} p-6 text-sm text-warm-gray-600`}>No applicants marked {APPLICANT_STATUS_LABELS[filter as keyof typeof APPLICANT_STATUS_LABELS]}.</p>
        : <ul className="space-y-3">{shown.map(applicant => <ApplicantCard key={applicant.id} applicant={applicant} canSort={isPoster(job, viewer)} />)}</ul>}
      {offered && <div className="mt-4 lg:hidden"><ApplicantsOffer jobId={job.id} cents={offered.cents} /></div>}
    </>}
  </div>;
}

function ApplicantCard({ applicant, canSort }: { applicant: Applicant; canSort: boolean }) {
  const facts = [applicant.location, `Applied ${day(applicant.createdAt)}`].filter(Boolean).join(" · ");
  return <li data-testid={`applicant-${applicant.id}`} className={`${card} min-w-0 p-5 [overflow-wrap:anywhere]`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-[1_1_260px] gap-3">
        <CreatorAvatar name={applicant.name} brand={applicant.brand} seed={applicant.id} className="size-11 !h-11 text-sm" />
        <div className="min-w-0">
        <h2 className="text-[17px] font-semibold text-warm-gray-900">{applicant.name}</h2>
        {applicant.headline && <p className="mt-0.5 text-sm text-warm-gray-700">{applicant.headline}</p>}
        <p className="mt-1 text-[13px] text-warm-gray-600">{facts}{applicant.verified ? <> · <span className="text-[#0F5C2E] dark:text-[#6EE7A0]">✓ {applicant.verified} verified {applicant.verified === 1 ? "hire" : "hires"}</span></> : null}</p>
        </div>
      </div>
      {canSort ? <ApplicantStatusControl applicationId={applicant.id} name={applicant.name} status={applicant.status} />
        : <span className="inline-flex h-8 items-center rounded-[6px] border border-field-line px-2.5 text-[13px] text-warm-gray-700">{APPLICANT_STATUS_LABELS[applicant.status]}</span>}
    </div>
    <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-warm-gray-800">{applicant.replyHref ? applicant.message : "This creator deleted their account, so their details are gone from here."}</p>
    {applicant.rates.length > 0 && <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">{applicant.rates.map(rate => <div key={rate.label} className="flex gap-1.5"><dt className="text-warm-gray-600">{rate.label}</dt><dd className="font-mono text-warm-gray-900">from {rate.value}</dd></div>)}</dl>}
    {applicant.links.length > 0 && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">{applicant.links.map(link => <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-8 items-center gap-1 text-warm-gray-900 underline decoration-field-line-strong underline-offset-4">{link.handle === link.label ? link.label : <>{link.label} <span className="font-semibold">{link.handle}</span></>}<ExternalLink size={12} aria-hidden="true" /></a>)}</p>}
    {applicant.replyHref && <div className="mt-4 flex flex-wrap gap-2">
      <a href={applicant.replyHref} className={secondary}><Mail size={15} aria-hidden="true" />Reply</a>
      <Link href={`/applications/${encodeURIComponent(applicant.id)}/profile`} className={secondary}>Full profile</Link>
    </div>}
  </li>;
}
