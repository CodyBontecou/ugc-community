"use client";
import { useState } from "react";

/** Admin: stop a brand from inviting creators, or let it invite again. */
export function InviteBlockButton({ userId, blocked: initial }: { userId: string; blocked: boolean }) {
  const [blocked, setBlocked] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setBusy(true); setError("");
    const response = await fetch("/api/admin/invite-blocks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, blocked: !blocked }) }).catch(() => null);
    if (response?.ok) setBlocked(!blocked); else setError("Didn’t save");
    setBusy(false);
  }
  return <span className="inline-flex items-center gap-2">
    <button type="button" onClick={toggle} disabled={busy} className="inline-flex min-h-9 items-center rounded-[8px] border border-field-line bg-surface px-3 text-sm font-medium hover:bg-peach-100 disabled:opacity-50">
      {blocked ? "Let this brand invite again" : "Stop this brand from inviting"}</button>
    {error && <span role="alert" className="text-sm text-error">{error}</span>}
  </span>;
}
