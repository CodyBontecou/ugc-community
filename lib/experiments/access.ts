// Machine access to experiment results, for isobot's experiments duty (docs/experiments.md, "isobot").
// The token is the EXPERIMENTS_REPORT_TOKEN secret on the app Worker. Without it set, the endpoint is closed.

/** True when the request carries `Authorization: Bearer <token>` for a configured token. Constant time. */
export function reportTokenOk(headers: Headers, token: string | undefined): boolean {
  if (!token || token.length < 32) return false;
  const given = headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] || "";
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(token);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}
