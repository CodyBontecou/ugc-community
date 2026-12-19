import * as z from "zod";
import { PAY_TYPES } from "./model";
import { questionsSchema } from "./clarifications";
import { TAGS } from "./tags";
import { MAX_REJECTION_REASON } from "./rejection-email";
export const reviewSchema = z.object({
  id: z.string().min(1).max(100), expectedUpdatedAt: z.iso.datetime(), action: z.enum(["publish", "reject", "close", "clarify"]),
  company: z.string().max(160), title: z.string().max(200), description: z.string().max(12_000),
  compensationType: z.enum(PAY_TYPES), compensationText: z.string().max(2000), cashAmount: z.number().positive().max(10_000_000).nullable(),
  deliverables: z.string().max(3000), eligibility: z.string().max(3000), usageRights: z.string().max(3000),
  applicationEmail: z.union([z.email().max(254), z.literal("")]).optional(),
  applicationUrl: z.string().max(2000), closingAt: z.iso.datetime().nullable(), campaignKey: z.string().max(200),
  notes: z.string().max(3000), verified: z.boolean(),
  /** For "reject" only: the reason emailed to the brand and shown on its dashboard (the notes stay private). Omitted or empty: a generic one. */
  rejectionReason: z.string().max(MAX_REJECTION_REASON).optional(),
  /** For "clarify" only: what to ask the brand (1 to 4 questions). */
  questions: questionsSchema.optional(),
  /** Omitted: keep the stored countries. Empty: clear them (worldwide or unknown). */
  applicantCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60).optional(),
  /** Omitted: keep the stored tags. */
  tags: z.array(z.enum(TAGS)).max(TAGS.length).optional(),
  /**
   * Guaranteed pay per video in approximate USD, for listings without structured pay terms (older listings). Omitted:
   * keep the stored figure. Null: clear it. Ignored when the listing has structured terms: it is worked out from them.
   */
  payPerVideoUsd: z.number().positive().max(1_000_000).nullable().optional(),
  /** Takes the logo off the listing. */
  removeLogo: z.boolean().optional(),
  /** Takes the example videos off the listing. */
  removeExampleVideos: z.boolean().optional(),
});
