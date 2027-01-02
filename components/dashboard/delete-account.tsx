"use client";

import { useState } from "react";

/** Settings: deletes the account after typing DELETE (app/api/account/delete). */
export function DeleteAccount() {
  const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function remove() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(body.error || "Something went wrong. Please try again."); setBusy(false); return; }
      // The session is gone on the server; this clears the browser's cookies for it.
      await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
      window.location.assign("/");
    } catch { setError("Can’t reach ugc.community. Check your connection and try again."); setBusy(false); }
  }
  return <div className="rounded-[12px] border border-field-line bg-surface p-5 sm:p-6">
    <h3 className="mb-2 font-medium text-warm-gray-900">Delete account</h3>
    <p className="text-sm text-warm-gray-500">Your live listings close, and your profile, files and details are removed, also from applications you sent. Brands may still have the email they got with an application. Paid features on a live listing aren’t refunded. This can’t be undone.</p>
    {!open ? <button type="button" data-testid="delete-account-open" onClick={() => setOpen(true)} className="mt-4 inline-flex h-10 items-center rounded-[8px] border border-field-line px-4 text-sm font-medium text-error hover:bg-peach-100">Delete my account</button>
      : <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); if (confirm === "DELETE" && !busy) void remove(); }}>
        <label className="block text-sm text-warm-gray-900" htmlFor="delete-confirm">Type DELETE to confirm</label>
        <input id="delete-confirm" data-testid="delete-account-confirm" autoComplete="off" autoCapitalize="characters" value={confirm} onChange={event => setConfirm(event.target.value)} className="h-11 w-full max-w-[280px] rounded-[8px] border border-field-line bg-field px-3 text-base text-warm-gray-900" />
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" data-testid="delete-account-submit" disabled={confirm !== "DELETE" || busy} className="inline-flex h-10 items-center rounded-[8px] bg-ink px-4 text-sm font-medium text-on-ink disabled:opacity-50">{busy ? "Deleting…" : "Delete for good"}</button>
          <button type="button" disabled={busy} onClick={() => { setOpen(false); setConfirm(""); setError(""); }} className="inline-flex h-10 items-center rounded-[8px] border border-field-line px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Keep my account</button>
        </div>
      </form>}
  </div>;
}
