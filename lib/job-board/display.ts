// Browser-safe labels and links. Keep validation and import processing out.
export const PAY_TYPES = ["cash", "mixed", "performance_only", "affiliate", "gifted_or_unpaid", "unspecified"] as const;
export const PAY_LABELS: Record<string, string> = { cash: "Guaranteed cash", mixed: "Base + variable pay", performance_only: "Performance only", affiliate: "Affiliate / commission", gifted_or_unpaid: "Gifted / unpaid", unspecified: "Pay not specified" };
export function safeLink(value: string) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

/**
 * The outbound Apply link, tagged so the brand's analytics credits ugc.community.
 * Submissions have referral and utm parameters stripped (stripReferral), so these are ours;
 * a utm parameter the stored link still carries is kept rather than overwritten.
 */
export function applyLink(value: string, jobId: string) {
  const safe = safeLink(value);
  if (!safe) return null;
  const url = new URL(safe);
  const tags = { utm_source: "ugc.community", utm_medium: "referral", utm_campaign: "job_board", utm_content: jobId };
  for (const [key, tag] of Object.entries(tags)) if (!url.searchParams.has(key)) url.searchParams.set(key, tag);
  return url.href;
}

/** Outbound Apply buttons link here: app/go/[jobId] counts the click, then redirects to applyLink (lib/job-board/apply-clicks.ts). */
export const goPath = (jobId: string) => `/go/${encodeURIComponent(jobId)}`;

/** rel for outbound Apply links: no noreferrer, so the destination sees ugc.community as the referrer. */
export const APPLY_LINK_REL = "noopener nofollow";

/**
 * How a listing takes applications. A listing can take both: quick apply (its application email) and the brand's own
 * page (its application link). Quick apply is then the primary action and the brand's page a secondary link under it.
 * `site` is the counted /go path, or null when the link is missing or unsafe.
 */
export function applyOptions(job: { id: string; application_url: string; email_apply_enabled?: number | null }) {
  const quick = Boolean(job.email_apply_enabled), site = applyLink(job.application_url, job.id) ? goPath(job.id) : null;
  const how = quick && site ? "Quick apply by email, or on the brand’s site" : quick ? "Quick apply by email" : site ? "On the brand’s site" : "See the brief";
  return { quick, site, how };
}
