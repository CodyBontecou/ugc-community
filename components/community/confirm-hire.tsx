"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck } from "lucide-react";
import type { CreatorCollab } from "@/lib/job-board/collabs";

const MAX_NOTE = 280;
const ghost = "inline-flex min-h-9 items-center rounded-[8px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";

/**
 * The verified-work control on a sent application (design "Asking a brand to confirm a hire"): ask once, then see
 * where the request stands.
 */
export function ConfirmHire({ applicationId, company, jobTitle, initial, openRequests }: {
  applicationId: string; company: string; jobTitle: string; initial: CreatorCollab | null; openRequests: number;
}) {
  const [collab, setCollab] = useState(initial);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function withdraw() {
    if (!collab) return;
    setError("");
    const response = await fetch(`/api/job-board/collabs/${collab.id}`, { method: "DELETE" });
    if (response.ok) setCollab({ ...collab, status: "withdrawn" });
    else setError((await response.json().catch(() => ({}))).error || "Could not withdraw the request");
  }

  if (collab) {
    const line = {
      requested: <>Waiting for {company} · <button type="button" onClick={withdraw} className="underline underline-offset-4 hover:text-warm-gray-900">Withdraw request</button></>,
      confirmed: <span className="inline-flex items-center gap-1 font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={14} aria-hidden="true" />Verified · <a href="/dashboard/verified" className="underline underline-offset-4">See on profile</a></span>,
      declined: <>{company} didn’t confirm this hire. Only you see this.</>,
      expired: <>{company} didn’t answer within 14 days.</>,
      withdrawn: <>You withdrew the request.</>,
      revoked: <>Removed by ugc.community.</>,
    }[collab.status];
    return <p className="basis-full text-[13px] text-warm-gray-600">{line}{error && <span role="alert" className="ml-2 text-[#A51D26] dark:text-[#FF8A8F]">{error}</span>}</p>;
  }
  return <>
    <span className="basis-full"><button type="button" onClick={() => setOpen(true)} className={ghost}>Got hired? Ask to confirm</button></span>
    {open && <RequestDialog applicationId={applicationId} company={company} jobTitle={jobTitle} openRequests={openRequests} onClose={() => setOpen(false)} onSent={setCollab} />}
  </>;
}

function RequestDialog({ applicationId, company, jobTitle, openRequests, onClose, onSent }: {
  applicationId: string; company: string; jobTitle: string; openRequests: number; onClose: () => void; onSent: (collab: CreatorCollab) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState(""), [state, setState] = useState<"idle" | "sending" | "sent">("idle"), [error, setError] = useState("");
  const [sent, setSent] = useState<CreatorCollab | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const full = openRequests >= 5;
  async function send(event: FormEvent) {
    event.preventDefault(); setState("sending"); setError("");
    try {
      const response = await fetch("/api/job-board/collabs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId, note }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send the request");
      setSent(result.collab); setState("sent");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not send the request"); setState("idle"); }
  }
  const close = () => ref.current?.close();
  return <dialog ref={ref} onClose={() => { if (sent) onSent(sent); onClose(); }} aria-labelledby="confirm-heading" className="m-auto w-[min(500px,92vw)] rounded-[14px] border border-field-line bg-surface p-6 text-warm-gray-900 backdrop:bg-black/60">
    <h2 id="confirm-heading" className="text-xl tracking-[-0.02em]">{state === "sent" ? "Request sent" : `Ask ${company} to confirm`}</h2>
    {state === "sent" ? <>
      <p role="status" className="mb-5 mt-2 text-sm text-warm-gray-700">Request sent to {company}. We’ll email you when they answer.</p>
      <button type="button" onClick={close} className="primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold">Done</button>
    </> : full ? <>
      <p className="mb-5 mt-2 text-sm text-warm-gray-700"><strong className="font-medium">You have 5 open requests.</strong> Wait for a brand to answer, or withdraw one, before asking another.</p>
      <button type="button" onClick={close} className={ghost}>Close</button>
    </> : <form onSubmit={send}>
      <p className="mt-2 text-sm text-warm-gray-700">We’ll email the address that received your application for <strong className="font-medium">{jobTitle}</strong> and ask whether they hired you. If they say yes, it shows on your profile as verified work.</p>
      <label className="mt-4 block text-sm font-medium">Note to the brand <span className="font-normal text-warm-gray-500">(optional)</span>
        <textarea value={note} onChange={event => setNote(event.target.value.slice(0, MAX_NOTE))} rows={3} className="mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-3 py-2 text-sm font-normal" /></label>
      <p className="mt-1 text-right font-mono text-xs text-warm-gray-500">{note.length} / {MAX_NOTE}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-warm-gray-600">
        <li>You can ask once per application.</li>
        <li>The brand has 14 days to answer. We send one reminder on day 7.</li>
        <li>If they say no, only you see it.</li>
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="submit" disabled={state === "sending"} className="primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold disabled:opacity-50">{state === "sending" ? "Sending…" : "Send request"}</button>
        <button type="button" onClick={close} className="min-h-11 rounded-[8px] border border-field-line px-5 text-sm font-semibold">Cancel</button>
      </div>
    </form>}
  </dialog>;
}
