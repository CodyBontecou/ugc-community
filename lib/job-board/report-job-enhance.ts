/** Sends the "Report this listing" form (components/job-board/report-job.tsx) without leaving the page. Installs once. */
let installed = false;

export function installReportJob() {
  if (installed) return;
  installed = true;
  document.addEventListener("click", event => {
    const cancel = event.target instanceof Element ? event.target.closest("[data-report-cancel]") : null;
    const details = cancel?.closest("details");
    if (!details) return;
    details.open = false;
    const error = details.querySelector<HTMLElement>("[data-report-error]");
    if (error) error.hidden = true;
  });
  document.addEventListener("submit", event => {
    const form = event.target instanceof HTMLFormElement && event.target.matches("[data-report-form]") ? event.target : null;
    const root = form?.closest<HTMLElement>("[data-report-job]");
    if (!form || !root) return;
    event.preventDefault();
    void send(form, root);
  });
}

async function send(form: HTMLFormElement, root: HTMLElement) {
  const error = form.querySelector<HTMLElement>("[data-report-error]"), submit = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const show = (message: string) => { if (error) { error.textContent = message; error.hidden = false; } };
  const data = new FormData(form), reason = String(data.get("reason") || "");
  if (!reason) { show("Choose a reason"); return; }
  if (error) error.hidden = true;
  const label = submit?.textContent || "Send report";
  if (submit) { submit.disabled = true; submit.textContent = "Sending…"; }
  try {
    const response = await fetch("/api/job-board/job-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId: root.dataset.reportJob, reason, details: String(data.get("details") || "") }) });
    const result = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new Error(result.error || "Could not send your report");
    const details = root.querySelector("details"), sent = root.querySelector<HTMLElement>("[data-report-sent]");
    if (details) details.hidden = true;
    if (sent) sent.hidden = false;
  } catch (failure) {
    show(failure instanceof Error ? failure.message : "Could not send your report");
  } finally {
    if (submit) { submit.disabled = false; submit.textContent = label; }
  }
}
