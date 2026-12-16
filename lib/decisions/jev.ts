import * as z from "zod";

/**
 * Minimal client for a decision model (TypeSafe's Jev) through OpenRouter's Decisions endpoint. The endpoint is
 * alpha ("the shape may change"), so everything provider-specific stays in this file: callers send a state and named
 * questions and get typed answers back. Billing is per input token ($0.042/M at launch); output is free.
 * Docs: https://openrouter.ai/docs/guides/community/jev-tutorial
 */
export const DECISIONS_URL = "https://openrouter.ai/api/alpha/decisions";
/** Pinned so scores stay comparable over the shadow period; the response reports the dated snapshot. */
export const DECISION_MODEL = "typesafe/jev-1.13";

export type Question =
  | { type: "noul"; instructions: string; criteria?: { true?: string; false?: string } }
  | { type: "choice"; instructions?: string; criteria: Record<string, string> }
  | { type: "score"; instructions?: string; criteria: string[] };

const confidence = z.number().optional();
const answerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("noul"), noul: z.number(), confidence }),
  z.object({ type: z.literal("choice"), choice: z.string(), probabilities: z.record(z.string(), z.number()), confidence }),
  z.object({ type: z.literal("score"), score: z.number(), probabilities: z.record(z.string(), z.number()), confidence }),
  z.object({ type: z.literal("refusal") }),
]);
const responseSchema = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.looseObject({ type: z.string() })),
  usage: z.looseObject({ input_tokens: z.number(), cost: z.number().optional() }),
});

export type Answer = z.infer<typeof answerSchema> | { type: "unknown" };
export interface Decision { model: string; answers: Record<string, Answer>; cost: number | null; inputTokens: number; latencyMs: number }

export class DecisionError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export async function decide(apiKey: string, state: unknown, questions: Record<string, Question>, options: { fetcher?: typeof fetch; timeoutMs?: number } = {}): Promise<Decision> {
  const started = Date.now();
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(DECISIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: DECISION_MODEL, state, questions }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch (error) {
    throw new DecisionError(`Decision request failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const text = await response.text();
  if (!response.ok) {
    let message = text.slice(0, 300);
    try { message = String(JSON.parse(text)?.error?.message ?? message); } catch { /* not JSON */ }
    throw new DecisionError(`Decision API ${response.status}: ${message}`, response.status);
  }
  let parsed: z.infer<typeof responseSchema>;
  try { parsed = responseSchema.parse(JSON.parse(text)); } catch { throw new DecisionError("Decision API returned an unexpected response"); }
  // An answer type this client doesn't know (the API is alpha) is kept as "unknown" rather than failing the rest.
  const answers = Object.fromEntries(Object.entries(parsed.answers).map(([name, raw]) => {
    const answer = answerSchema.safeParse(raw);
    return [name, answer.success ? answer.data : { type: "unknown" as const }];
  }));
  return { model: parsed.model, answers, cost: parsed.usage.cost ?? null, inputTokens: parsed.usage.input_tokens, latencyMs: Date.now() - started };
}
