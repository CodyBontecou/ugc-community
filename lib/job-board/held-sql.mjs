/**
 * SQL condition on `board_jobs`: approved already, and waiting only for the brand to confirm an address
 * (held-approvals.ts). Such a listing needs nothing from a reviewer, so review queues leave it out. An approval of an
 * older version of the listing doesn't count. Plain JS so scripts/live runs without a build step.
 */
export const HELD_APPROVAL = "EXISTS (SELECT 1 FROM board_held_approvals h WHERE h.job_id=board_jobs.id AND h.job_updated_at=board_jobs.updated_at)";
