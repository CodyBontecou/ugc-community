// Where /sign-in sends someone afterwards. Only listed same-site paths pass, so a crafted sign-in link can't send people
// to another site or an unexpected page; anything else lands on /dashboard.

/** Request header the middleware sets on dashboard requests: the path and query being visited, for the sign-in return. */
export const RETURN_TO_HEADER = "x-ugc-return-to";

const JOB_ID = /^[a-zA-Z0-9-]{1,64}$/;

/** A listing's dashboard page, as linked from brand emails: only `job` and `offer` (1 or featured) are kept (utm and the rest are dropped). */
function postingsDestination(url: URL) {
  const job = url.searchParams.get("job");
  if (!job) return "/dashboard/postings";
  if (!JOB_ID.test(job)) return null;
  const params = new URLSearchParams({ job });
  const offer = url.searchParams.get("offer");
  if (offer === "1" || offer === "featured") params.set("offer", offer);
  return `/dashboard/postings?${params}`;
}

export function signInCallback(requested: string | null | undefined): string {
  if (!requested || !requested.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) return "/dashboard";
  if (requested === "/apply-profile" || requested === "/dashboard/saved" || /^\/jobs\/[a-zA-Z0-9-]+(\/apply)?$/.test(requested)) return requested;
  // Back to the list a signed-out visitor was unlocking (components/showcase/list-lock.tsx).
  if (["/", "/jobs", "/ugc-creators"].includes(requested) || /^\/ugc-jobs\/[a-z0-9-]+$/.test(requested)) return requested;
  if (requested === "/post-job") return "/post-job";
  if (requested === "/database") return "/jobs";
  let url: URL;
  try { url = new URL(requested, "https://ugc.community"); } catch { return "/dashboard"; }
  if (url.origin !== "https://ugc.community") return "/dashboard";
  if (url.pathname === "/dashboard/postings") return postingsDestination(url) ?? "/dashboard";
  // Back from the checkout the job form opened (app/post-job/page.tsx), signed out meanwhile.
  const posted = url.searchParams.get("posted");
  if (url.pathname === "/post-job" && posted && JOB_ID.test(posted)) return `/post-job?posted=${posted}&featured=${url.searchParams.get("featured") === "success" ? "success" : "cancelled"}`;
  return "/dashboard";
}
