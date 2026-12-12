import { COMMUNITY_REPORT_REASONS, type CommunitySubject } from "../job-board/community-reports-shared";

/**
 * A creator profile rendered by the public Worker (lib/public-site/creator-page.ts) has no React in the browser. This
 * does what the profile's client components do there, from their data-* attributes (components/community/
 * profile-portfolio.tsx): the portfolio's format filter, and the Report buttons' dialog (same markup as ReportDialog).
 * Installs once.
 */
let installed = false;

export function installProfile() {
  if (installed) return;
  installed = true;
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    const chip = target?.closest<HTMLButtonElement>("button[data-portfolio-format]");
    if (chip) { filter(chip); return; }
    const report = target?.closest<HTMLButtonElement>("button[data-community-report]");
    if (report && report.dataset.communityReport! in COMMUNITY_REPORT_REASONS) openReport(report.dataset as Record<string, string>);
  });
}

/** Shows the grid's videos in the chip's format ("All" shows every one); the chip takes the pressed look. */
function filter(chip: HTMLButtonElement) {
  const group = chip.closest("[role=group]"), chips = [...(group?.querySelectorAll<HTMLButtonElement>("button[data-portfolio-format]") ?? [])];
  const pressed = chips.find(button => button.getAttribute("aria-pressed") === "true"), idle = chips.find(button => button.getAttribute("aria-pressed") !== "true");
  if (!pressed || pressed === chip || !idle) return;
  const [on, off] = [pressed.className, idle.className];
  for (const button of chips) { const active = button === chip; button.setAttribute("aria-pressed", String(active)); button.className = active ? on : off; }
  const format = chip.dataset.portfolioFormat!;
  group?.closest("section")?.querySelectorAll<HTMLElement>("li[data-formats]").forEach(item => {
    item.hidden = format !== "All" && !item.dataset.formats!.split("|").includes(format);
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function openReport(data: Record<string, string>) {
  const subject = data.communityReport as CommunitySubject;
  const dialog = el("dialog", { className: "m-auto w-[min(460px,92vw)] rounded-[14px] border border-field-line bg-surface p-6 text-warm-gray-900 backdrop:bg-black/60" });
  dialog.setAttribute("aria-labelledby", "report-heading");
  const close = () => dialog.close();
  const error = el("p", { className: "text-sm font-medium text-[#B0213F] dark:text-[#FF8A8F]", hidden: true });
  error.setAttribute("role", "alert");
  const submit = el("button", { type: "submit", className: "primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold disabled:opacity-50" }, "Send report");
  const cancel = el("button", { type: "button", className: "min-h-11 rounded-[8px] border border-field-line px-5 text-sm font-semibold", onclick: close }, "Cancel");
  const reasons = Object.entries(COMMUNITY_REPORT_REASONS[subject]).map(([value, text]) => {
    const input = el("input", { type: "radio", name: "reason", value, className: "size-4 accent-coral-dark" });
    return el("label", { className: "flex min-h-10 items-center gap-3 text-sm" }, input, text);
  });
  const details = el("textarea", { name: "details", maxLength: 500, rows: 3, className: "mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-3 py-2 text-sm font-normal" });
  const form = el("form", { className: "space-y-3" },
    el("fieldset", { className: "space-y-1" }, el("legend", { className: "mb-1 text-sm font-medium" }, "What’s wrong?"), ...reasons),
    el("label", { className: "block text-sm font-medium" }, "Details ", el("span", { className: "font-normal text-warm-gray-500" }, "(optional)"), details),
    error, el("div", { className: "flex flex-wrap gap-2 pt-1" }, submit, cancel));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const reason = String(new FormData(form).get("reason") || "");
    if (!reason) { error.textContent = "Choose a reason"; error.hidden = false; return; }
    error.hidden = true; submit.disabled = true; submit.textContent = "Sending…";
    try {
      const response = await fetch("/api/job-board/community-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subjectType: subject, subjectId: data.reportId, reason, details: details.value }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not send your report");
      const done = el("button", { type: "button", className: "primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold", onclick: close }, "Done");
      const status = el("p", { className: "mb-4 text-sm" }, "Thanks. An admin will look at it. The creator isn’t told who reported it.");
      status.setAttribute("role", "status");
      form.replaceWith(status, done);
      done.focus();
    } catch (failure) {
      error.textContent = failure instanceof Error ? failure.message : "Could not send your report"; error.hidden = false;
      submit.disabled = false; submit.textContent = "Send report";
    }
  });
  dialog.append(el("h2", { id: "report-heading", className: "text-xl tracking-[-0.02em]" }, data.reportHeading || "Report"), el("p", { className: "mb-4 mt-1 text-sm text-warm-gray-600" }, data.reportContext || ""), form);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
