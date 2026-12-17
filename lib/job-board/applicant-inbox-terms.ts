/** Labels a listing's poster can put on an application (lib/job-board/applicant-inbox.ts). No imports: the client control uses these. */
export const APPLICANT_STATUSES = ["new", "shortlisted", "not_a_fit", "hired"] as const;
export type ApplicantStatus = typeof APPLICANT_STATUSES[number];
export const APPLICANT_STATUS_LABELS: Record<ApplicantStatus, string> = { new: "New", shortlisted: "Shortlisted", not_a_fit: "Not a fit", hired: "Hired" };
export const isApplicantStatus = (value: unknown): value is ApplicantStatus => APPLICANT_STATUSES.includes(value as ApplicantStatus);
