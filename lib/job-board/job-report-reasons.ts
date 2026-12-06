/** Why someone reports a job listing. Client-safe: the report form imports these. */
export const JOB_REPORT_REASONS = {
  scam: "Scam or fake job",
  payment: "Asks creators to pay, or for bank or personal details",
  broken_link: "The application link is broken",
  filled: "The job is filled or no longer available",
  misleading_pay: "The pay or terms are not what the listing says",
  other: "Something else",
} as const;
export type JobReportReason = keyof typeof JOB_REPORT_REASONS;
