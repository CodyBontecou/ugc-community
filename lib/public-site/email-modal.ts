// Browser-only. Opens the v3 email box (components/showcase/email-modal.tsx) once the job list fills the screen.
// Once per visitor every two weeks; never for a visitor who already signed up in it, and never on a job page.
// Preview: add ?email-box to any page that renders the box to open it right away, whatever localStorage says.
// A preview reads and writes nothing, so it doesn't change when the box next shows for you normally.
export const EMAIL_MODAL_KEY = "ugc.emailModal";
export const EMAIL_MODAL_PREVIEW = "email-box";
const QUIET_DAYS = 14;

/** Whether the box may open: not shown in the last two weeks and not already signed up. */
export function emailModalDue(stored: string | null, now = Date.now()) {
  if (!stored) return true;
  if (stored === "joined") return false;
  const at = Number(stored);
  return !Number.isFinite(at) || now - at > QUIET_DAYS * 86400_000;
}

let installed = false;
export function installEmailModal(doc: Document = document, win: Window = window) {
  const dialog = doc.querySelector<HTMLDialogElement>("dialog[data-email-modal]");
  const preview = new URLSearchParams(win.location.search).has(EMAIL_MODAL_PREVIEW);
  if (installed || !dialog || typeof dialog.showModal !== "function" || (!preview && /^\/jobs\/[^/]+/.test(win.location.pathname))) return;
  installed = true;
  let storage: Storage | null = null;
  if (!preview) {
    try { storage = win.localStorage; } catch { /* private mode: never open */ }
    if (!storage || !emailModalDue(storage.getItem(EMAIL_MODAL_KEY))) return;
  }
  // The job list: the ranked table on the homepage, the cards on /jobs.
  const feed = doc.querySelector<HTMLElement>("[data-email-modal-trigger]");
  if (!feed && !preview) return;
  // Non-modal, like TrustMRR's card: the page stays usable underneath.
  const open = () => {
    if (dialog.open || doc.querySelector("dialog[open]")) return;
    storage?.setItem(EMAIL_MODAL_KEY, String(Date.now()));
    dialog.show();
    // show() focuses the first control, the close button, and lights its focus ring before anyone touched the card.
    // Focus the card itself instead: keyboard users still Tab straight to the close button and the email field.
    dialog.querySelector<HTMLElement>("[data-email-card]")?.focus({ preventScroll: true });
  };
  dialog.querySelector("[data-email-modal-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", event => { if (event.key === "Escape") dialog.close(); });
  // Digest or instant alert: one card, two forms.
  const switcher = dialog.querySelector<HTMLButtonElement>("[data-email-switch]");
  switcher?.addEventListener("click", () => {
    const tabs = dialog.querySelectorAll<HTMLElement>("[data-email-tab]");
    tabs.forEach(tab => { tab.hidden = !tab.hidden; });
    const alert = !dialog.querySelector<HTMLElement>("[data-email-tab=alert]")!.hidden;
    switcher.textContent = alert ? "Rather get everything on Mondays?" : "Want only some jobs? Get an instant alert";
    dialog.querySelector<HTMLInputElement>(`[data-email-tab=${alert ? "alert" : "digest"}] input[type=email]`)?.focus();
  });
  // A sign-up from the box stops it for good.
  dialog.addEventListener("submit", event => {
    if (event.target instanceof HTMLFormElement && event.target.hasAttribute("data-email-signup")) storage?.setItem(EMAIL_MODAL_KEY, "joined");
  });
  if (preview || !feed) { win.setTimeout(open, 600); return; }
  // "The job feed becomes the main view": the list's top has scrolled into the upper third of the screen.
  const check = () => {
    if (feed.getBoundingClientRect().top > win.innerHeight / 3 || win.scrollY < 200) return;
    win.removeEventListener("scroll", onScroll);
    win.setTimeout(open, 600);
  };
  let frame = 0;
  const onScroll = () => { if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; check(); }); };
  win.addEventListener("scroll", onScroll, { passive: true });
}
