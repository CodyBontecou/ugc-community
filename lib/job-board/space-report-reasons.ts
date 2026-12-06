/** Report reasons and targets for creator spaces. Client-safe: the report form imports these. */
export const REPORT_REASONS = {
  scam: "Scam, or asks for payment or personal details",
  impersonation: "Pretends to be someone else, a brand or ugc.community",
  offensive: "Offensive, hateful or sexual content",
  spam: "Spam or misleading",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
/** Where a report came from: the page's own public identifier, never the creator's account id. */
export interface ReportTarget { source: "share" | "public" | "application"; id: string }
