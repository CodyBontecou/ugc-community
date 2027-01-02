import type { D1Database } from "@/cloudflare-env";
import type { AppApplicants, AppCreatorPage, AppCreators, AppDashboard, AppFeed, AppJob, AppJobPage, AppMe, AppPostings, AppPostJob, AppSaved } from "./contract";
import { postingPage, postingReport, PostingNotFound } from "@/lib/analytics/postings";
import { reportDays } from "@/lib/analytics/model";
import { inboxJob, isPoster, listApplicants, markApplicantsViewed } from "@/lib/job-board/applicant-inbox";
import { listCreatorApplications } from "@/lib/job-board/application-history";
import type { Application } from "@/lib/job-board/applications";
import { applyState } from "@/lib/job-board/apply-state";
import { communityFilters, directoryFilters, filterCreators, refineCreators } from "@/lib/job-board/creator-directory";
import { dashboardRole, posterSummary } from "@/lib/job-board/dashboard-role";
import { publicJob } from "@/lib/job-board/job-page";
import type { BoardJob } from "@/lib/job-board/model";
import { payRange, sortValue } from "@/lib/job-board/pay";
import { enrichCreators } from "@/lib/job-board/creator-listing";
import { publicBrand } from "@/lib/job-board/profile-brand";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { getCreatorProfile, listPublicCreators, publicCreator, type CreatorProfile } from "@/lib/job-board/profiles";
import { openClarification } from "@/lib/job-board/clarifications";
import { editDraft, relistDraft } from "@/lib/job-board/listing-actions";
import { editedListing } from "@/lib/job-board/listing-edits";
import { openDraft } from "@/lib/job-board/post-drafts";
import { isSaved, savedJobs } from "@/lib/job-board/saved";
import { facetCounts, listBoardJobs } from "@/lib/job-board/search";
import { jobStats, moreJobs } from "@/lib/job-board/showcase";

/**
 * Reads for the iOS and Android app (docs/mobile-app.md). They return what the matching web page loads, from the same
 * queries; writes go to the site's existing /api/job-board routes. Every response lists its fields, so private columns
 * (submitter emails, review notes, other accounts' ids) can't reach the app when a row grows.
 */
export interface AppUser { id: string; name: string; email: string; image: string | null; emailVerified: boolean }
export interface AppContext {
  db: D1Database;
  /** Null when signed out. */
  user: AppUser | null;
  /** The brand opened its applicant list and something in it was new. */
  onApplicantsViewed?: (jobId: string) => Promise<void>;
}

/** Signed-out searches on /jobs show this many results, like the site (LOCK_AFTER in components/job-board/feed-view.tsx). */
export const SIGNED_OUT_RESULTS = 5;
const CREATORS_PER_PAGE = 24;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = <T = unknown>(body: T, status = 200) => Response.json(body, { status, headers });
const fail = (status: number, error: string) => json({ error }, status);

function appJob(job: BoardJob & { videos?: number | null; video_period?: string | null }): AppJob {
  return {
    id: job.id, company: job.company, company_slug: job.company_slug ?? null, company_logo: job.company_logo ?? null,
    title: job.title, description: job.description, deliverables: job.deliverables, eligibility: job.eligibility, usage_rights: job.usage_rights,
    compensation_type: job.compensation_type, compensation_text: job.compensation_text, pay_per_video_usd: job.pay_per_video_usd ?? null,
    videos: job.videos ?? null, video_period: job.video_period ?? null, tags: job.tags ?? null,
    application_url: job.application_url, email_apply_enabled: job.email_apply_enabled ?? 0,
    closing_at: job.closing_at, published_at: job.published_at, verified_at: job.verified_at,
    featured_until: job.featured_until ?? null, highlight_until: job.highlight_until ?? null,
  };
}

async function feed({ db, user }: AppContext, query: URLSearchParams) {
  const one = (key: string) => query.get(key) ?? "";
  const filters = { q: one("q").trim().slice(0, 100), pay: one("pay"), tag: one("tag"), sort: sortValue(one("sort")), page: Number(one("page")) || 1, ...payRange(one) };
  const searched = Boolean(filters.q || filters.pay || filters.minPay || filters.maxPay);
  const locked = searched && !user;
  const [result, counts] = await Promise.all([listBoardJobs(db, locked ? { ...filters, page: 1 } : filters), facetCounts(db, filters)]);
  const jobs = locked ? result.jobs.slice(0, SIGNED_OUT_RESULTS) : result.jobs;
  return json<AppFeed>({
    jobs: jobs.map(appJob), total: result.total, page: result.page, counts, locked: locked && result.total > jobs.length,
    nextPage: !locked && result.page * result.pageSize < result.total ? result.page + 1 : null,
  });
}

async function job({ db, user }: AppContext, id: string) {
  const row = await publicJob(db, id);
  if (!row) return fail(404, "This job isn’t listed any more.");
  const now = new Date().toISOString();
  const [stats, more, saved, existing, profile, today] = await Promise.all([
    jobStats(db, row), moreJobs(db, id),
    user ? isSaved(db, user.id, id) : false,
    user ? db.prepare("SELECT * FROM board_applications WHERE job_id=? AND user_id=?").bind(id, user.id).first<Application>() : null,
    user ? getCreatorProfile(db, user.id) : null,
    user ? db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE user_id=? AND created_at>=?").bind(user.id, new Date(Date.now() - 86400_000).toISOString()).first<{ n: number }>() : null,
  ]);
  const apply = user ? applyState({ job: row, open: !row.closed, existing, emailVerified: user.emailVerified, hasProfile: Boolean(profile), sentToday: today?.n ?? 0, now }) : null;
  return json<AppJobPage>({
    job: { ...appJob(row), company_website: row.company_website, applicant_countries: row.applicant_countries, example_videos: row.example_videos ?? null, closed: Boolean(row.closed) },
    stats, more: more.map(appJob), saved,
    // `savedMessage`: a saved application that wasn't sent can only be sent as written.
    apply: apply && { state: apply, savedMessage: existing && existing.status !== "sent" ? existing.message : null },
  });
}

/** Public profile fields. Rates only when the creator made them public. */
function publicProfile(profile: CreatorProfile) {
  const { rates, ratesVisibility, ...rest } = profile;
  return { ...rest, rates: ratesVisibility === "public" ? rates ?? null : null };
}

async function creators({ db }: AppContext, query: URLSearchParams) {
  const params = { q: query.get("q") ?? "", platform: query.get("platform") ?? "" };
  const listed = await listPublicCreators(db), matching = filterCreators(listed, directoryFilters(params));
  const refined = refineCreators(await enrichCreators(db, matching), communityFilters({ format: query.getAll("format"), verified: query.get("verified") ?? "", max: query.get("max") ?? "", sort: query.get("sort") ?? "" }));
  const page = Math.max(1, Math.floor(Number(query.get("page"))) || 1), start = (page - 1) * CREATORS_PER_PAGE;
  const shown = refined.slice(start, start + CREATORS_PER_PAGE);
  return json<AppCreators>({
    total: refined.length, page, nextPage: start + CREATORS_PER_PAGE < refined.length ? page + 1 : null,
    creators: shown.map(({ slug, profile, brand, extras }) => ({
      slug, profile: publicProfile(profile), brand,
      verified: extras.verified, videos: extras.videos, formats: extras.formats, thumbnails: extras.thumbnails, publicRate: extras.publicRate,
    })),
  });
}

async function creator({ db }: AppContext, slug: string) {
  const found = await publicCreator(db, slug);
  if (!found) return fail(404, "This creator isn’t listed.");
  const [brand, community] = await Promise.all([publicBrand(db, found.userId), profileCommunity(db, found.userId, found.profile, "public")]);
  return json<AppCreatorPage>({ slug: found.slug, profile: publicProfile(found.profile), brand, community });
}

async function me({ db }: AppContext, user: AppUser) {
  const [role, saved, brand] = await Promise.all([dashboardRole(db, user.id), getCreatorProfile(db, user.id), publicBrand(db, user.id)]);
  return json<AppMe>({ user, role: role.role, profile: saved, brand });
}

async function dashboard({ db }: AppContext, user: AppUser) {
  const [role, postings, applications] = await Promise.all([dashboardRole(db, user.id), posterSummary(db, user.id), listCreatorApplications(db, user.id)]);
  return json<AppDashboard>({ role: role.role, postings, applications });
}

async function postings({ db }: AppContext, user: AppUser, query: URLSearchParams, jobId: string | null) {
  try { return json<AppPostings>(await postingReport(db, user.id, { days: reportDays(query.get("days") ?? undefined), jobId, page: postingPage(query.get("page") ?? undefined) })); }
  catch (error) { if (error instanceof PostingNotFound) return fail(404, "Listing not found"); throw error; }
}

/** What /post-job opens with (app/post-job/page.tsx). Only the account's own listings load. */
async function postJob({ db }: AppContext, user: AppUser, query: URLSearchParams) {
  const from = query.get("from")?.slice(0, 100), asked = (round: Awaited<ReturnType<typeof openClarification>>) => ({ questions: round?.questions ?? [], questionsExpireAt: round?.expires_at ?? null });
  const edit = query.get("edit")?.slice(0, 100) || (from ? await editedListing(db, from, user.id) : null);
  if (edit) {
    const draft = await editDraft(db, edit, user.id);
    if (!draft) return fail(404, "Only a listing that is live or waiting for review can be edited.");
    return json<AppPostJob>({ mode: "edit", jobId: edit, pending: draft.pending, fields: draft.fields, ...asked(draft.openEditId ? await openClarification(db, draft.openEditId, user.id) : null) });
  }
  if (from) {
    const fields = await relistDraft(db, from, user.id);
    if (!fields) return fail(404, "Listing not found");
    const round = await openClarification(db, from, user.id);
    return json<AppPostJob>({ mode: round ? "changes" : "relist", jobId: round ? from : null, pending: false, fields, ...asked(round) });
  }
  return json<AppPostJob>({ mode: "new", jobId: null, pending: false, fields: (await openDraft(db, user.id))?.fields ?? [], ...asked(null) });
}

/** The app's inbox is for the account that posted the listing; admins use the website. */
async function applicants(context: AppContext, user: AppUser, jobId: string, seen: boolean) {
  const viewer = { id: user.id, admin: false }, listing = await inboxJob(context.db, jobId, viewer);
  if (!listing || !isPoster(listing, viewer)) return fail(404, "Listing not found");
  if (seen) {
    if (await markApplicantsViewed(context.db, listing.id)) await context.onApplicantsViewed?.(listing.id);
    return json({ ok: true });
  }
  return json<AppApplicants>({ job: { id: listing.id, title: listing.title, company: listing.company, status: listing.status }, ...await listApplicants(context.db, listing.id) });
}

export async function handleAppApi(request: Request, path: string[], context: AppContext): Promise<Response> {
  const [section = "", id = "", part = "", ...rest] = path, { user } = context, query = new URL(request.url).searchParams;
  const post = request.method === "POST", route = [section, id ? ":id" : "", part].filter(Boolean).join("/");
  // Marking applications seen tells creators, so it is its own request and never a side effect of loading the list.
  if (rest.length || !(request.method === "GET" || (post && route === "postings/:id/seen"))) return fail(rest.length ? 404 : 405, "Unknown request");
  if (!post) switch (route) {
    case "feed": return feed(context, query);
    case "jobs/:id": return job(context, id);
    case "creators": return creators(context, query);
    case "creators/:id": return creator(context, id);
  }
  if (!["me", "dashboard", "saved", "post-job", "postings", "postings/:id", "postings/:id/applicants", "postings/:id/seen"].includes(route)) return fail(404, "Unknown request");
  if (!user) return fail(401, "Sign in to continue");
  switch (route) {
    case "me": return me(context, user);
    case "dashboard": return dashboard(context, user);
    case "saved": return json<AppSaved>({ jobs: (await savedJobs(context.db, user.id)).map(row => ({ ...appJob(row), saved_at: row.saved_at, open: Boolean(row.open) })) });
    case "post-job": return postJob(context, user, query);
    case "postings": return postings(context, user, query, null);
    case "postings/:id": return postings(context, user, query, id.slice(0, 100));
    default: return applicants(context, user, id, route.endsWith("/seen"));
  }
}
