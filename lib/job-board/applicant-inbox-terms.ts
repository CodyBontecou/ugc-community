/** Labels a listing's poster can put on an application (lib/job-board/applicant-inbox.ts). No imports: the client control uses these. */
export const APPLICANT_STATUSES = ["new", "shortlisted", "not_a_fit", "hired"] as const;
export type ApplicantStatus = typeof APPLICANT_STATUSES[number];
export const APPLICANT_STATUS_LABELS: Record<ApplicantStatus, string> = { new: "New", shortlisted: "Shortlisted", not_a_fit: "Not a fit", hired: "Hired" };
export const isApplicantStatus = (value: unknown): value is ApplicantStatus => APPLICANT_STATUSES.includes(value as ApplicantStatus);
/** The labels with a button in the application email (lib/job-board/applicant-status-links.ts), and each button's text. */
export const EMAIL_STATUSES = ["shortlisted", "not_a_fit", "hired"] as const;
export type EmailStatus = typeof EMAIL_STATUSES[number];
export const EMAIL_STATUS_ACTIONS: Record<EmailStatus, string> = { shortlisted: "Shortlist", not_a_fit: "Not a fit", hired: "Hired" };
export const isEmailStatus = (value: unknown): value is EmailStatus => EMAIL_STATUSES.includes(value as EmailStatus);

/** What brands are told wherever opening or labelling an application marks it seen for its creator (board_applications.seen_at). */
export const APPLICANT_SEEN_NOTICE = "Creators can see that you’ve opened their application. They can’t see how you sort it.";
