import { isFeatured } from "../job-board/featured-terms";

/**
 * Signed-out visitors see only the newest few jobs and creators in every list (owner decision 2027-01-02): the homepage,
 * /jobs, category pages and /ugc-creators. The rest are left out of the HTML, not blurred, and a free-account box
 * (components/showcase/list-lock.tsx) says how many there are. Job pages and creator profiles stay open to everyone.
 */
export const OPEN_ITEMS = 5;

/** What a signed-out visitor sees of a job list: live Featured listings (brands paid for the pin), then the first few others. */
export function openJobs<T extends { featured_until?: string | null }>(jobs: T[], now = new Date().toISOString()): T[] {
  let others = 0;
  return jobs.filter(job => isFeatured(job, now) || ++others <= OPEN_ITEMS);
}
