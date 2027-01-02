import { ApprovalHeldError } from "./store";

/** A review that threw, as the reviewer sees it: a held approval counts as saved, known refusals go word for word, anything else as a retry. */
export function reviewErrorResponse(error: unknown, clarifyError: new (...args: never[]) => Error) {
  const message = error instanceof Error ? error.message : "Review failed";
  if (error instanceof ApprovalHeldError) return Response.json({ success: true, status: "held", waitingOn: error.emails }, { status: 202 });
  if (error instanceof clarifyError) return Response.json({ error: message }, { status: 409 });
  const known = /^(Listing |Confirm |Closing |Cash |Direct |Full |Campaign |External )/.test(message);
  return Response.json({ error: known ? message : "Could not save review; reload and retry" }, { status: known ? 409 : 503 });
}
