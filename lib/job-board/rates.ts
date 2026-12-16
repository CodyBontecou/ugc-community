import * as z from "zod";
import { RATE_FIELDS, RATE_VISIBILITY, type RateKey, type Rates } from "./rates-shared";

/** Input schemas for a creator's starting rates. Fields, types and display helpers are in ./rates-shared (no zod). */
export * from "./rates-shared";

const amount = z.number().int("Use whole dollars").min(1, "Rates start at $1").max(100_000, "That rate is too high").nullable().optional();
export const ratesSchema = z.object(Object.fromEntries(RATE_FIELDS.map(field => [field.key, amount])) as Record<RateKey, typeof amount>);
// The shared Rates type (./rates-shared) must stay what the schema produces: this fails to compile if they drift.
export const parseRates = (input: unknown): Rates => ratesSchema.parse(input);

export const ratesInputSchema = z.object({ rates: ratesSchema, visibility: z.enum(RATE_VISIBILITY) });
