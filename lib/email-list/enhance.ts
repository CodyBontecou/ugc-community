// Browser-only. One document-level listener for every <form data-email-signup> (components/email/email-signup.tsx),
// so it also covers forms that appear after a client-side navigation. Installed by lib/public-site/browser.ts on the
// static feed pages and by components/email/email-signup-script.tsx in the Next app.

import { TURNSTILE_FIELD, turnstileSiteKey, VERIFY_MESSAGE } from "./turnstile-keys";

const MESSAGES = {
  invalid: "Enter a full email address, like name@example.com.",
  error: "We couldn’t add you just now. Your address is still in the box. Try again in a moment.",
  verify: VERIFY_MESSAGE,
};

// Cloudflare Turnstile (lib/email-list/turnstile.ts): the server wants a token with each sign-up from a visitor who
// isn't signed in. The script loads only when someone focuses or submits a sign-up form, so pages don't pay for it.
// "interaction-only" keeps the widget hidden unless Cloudflare wants a click; then it appears under the field.
type Turnstile = { render(element: HTMLElement, options: Record<string, unknown>): string; remove(id: string): void };
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let turnstileLoading: Promise<Turnstile> | null = null;
function loadTurnstile(doc: Document): Promise<Turnstile> {
  const win = doc.defaultView as (Window & { turnstile?: Turnstile }) | null;
  if (win?.turnstile) return Promise.resolve(win.turnstile);
  return turnstileLoading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = doc.createElement("script");
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.onload = () => win?.turnstile ? resolve(win.turnstile) : reject(new Error("Turnstile did not load"));
    script.onerror = () => { turnstileLoading = null; reject(new Error("Turnstile did not load")); };
    doc.head.append(script);
  });
}
const widgets = new WeakMap<HTMLFormElement, string>();
/** A fresh token for this form (tokens are single-use, so each submit renders the widget again). */
async function turnstileToken(form: HTMLFormElement): Promise<string> {
  const doc = form.ownerDocument;
  const turnstile = await loadTurnstile(doc);
  const previous = widgets.get(form);
  if (previous) turnstile.remove(previous);
  let box = form.querySelector<HTMLElement>("[data-email-turnstile]");
  if (!box) {
    box = doc.createElement("div");
    box.setAttribute("data-email-turnstile", "");
    box.style.marginTop = "8px";
    const error = form.querySelector("[data-email-error]");
    if (error) error.before(box); else form.append(box);
  }
  const container = box;
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Turnstile timed out")), 120_000);
    widgets.set(form, turnstile.render(container, {
      sitekey: turnstileSiteKey(doc.location.hostname), appearance: "interaction-only", action: "email-signup",
      callback: (token: string) => { clearTimeout(timer); resolve(token); },
      "error-callback": () => { clearTimeout(timer); reject(new Error("Turnstile failed")); return true; },
    }));
  });
}

let installed = false;
export function installEmailSignups(doc: Document = document) {
  if (installed) return;
  installed = true;
  doc.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-email-signup")) return;
    event.preventDefault();
    void submit(form);
  });
  doc.addEventListener("focusin", event => {
    const form = event.target instanceof Element ? event.target.closest("form[data-email-signup]") : null;
    if (form) loadTurnstile(doc).catch(() => {});
  });
  doc.addEventListener("click", event => {
    const reset = event.target instanceof Element ? event.target.closest("[data-email-reset]") : null;
    const done = reset?.closest<HTMLElement>("[data-email-done]");
    const form = done?.parentElement?.querySelector<HTMLFormElement>("form[data-email-signup]");
    if (!done || !form) return;
    done.hidden = true;
    form.hidden = false;
    const input = form.querySelector<HTMLInputElement>("input[name=email]");
    if (input) { input.value = ""; input.focus(); }
  });
}

async function submit(form: HTMLFormElement) {
  const input = form.querySelector<HTMLInputElement>("input[name=email]")!;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const error = form.querySelector<HTMLElement>("[data-email-error]")!;
  const show = (message: string | null) => {
    error.hidden = !message;
    error.textContent = message || "";
    input.setAttribute("aria-invalid", message === MESSAGES.invalid ? "true" : "false");
    if (message) input.setAttribute("aria-errormessage", error.id || ""); else input.removeAttribute("aria-errormessage");
  };
  const email = input.value.trim();
  if (!input.checkValidity() || !email) { show(MESSAGES.invalid); input.focus(); return; }
  show(null);
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Sending…";
  try {
    let token: string;
    try { token = await turnstileToken(form); } catch { show(MESSAGES.verify); return; }
    const data = Object.fromEntries(new FormData(form));
    const response = await fetch(form.action, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin", body: JSON.stringify({ ...data, email, [TURNSTILE_FIELD]: token }) });
    const body = await response.json().catch(() => ({})) as { state?: string; error?: string };
    if (!response.ok) { show(response.status === 400 ? MESSAGES.invalid : body.error || MESSAGES.error); if (response.status === 400) input.focus(); return; }
    const root = form.parentElement!;
    const done = root.querySelector<HTMLElement>("[data-email-done]");
    if (!done) return;
    const title = done.querySelector<HTMLElement>("[data-email-done-title]")!, text = done.querySelector<HTMLElement>("[data-email-done-body]")!;
    const alert = form.dataset.emailKind === "alert";
    if (body.state === "subscribed" || body.state === "already") {
      title.textContent = alert ? "Your alert is on" : body.state === "already" ? "You’re already getting Monday jobs" : "You’re on the list";
      text.textContent = alert ? "New jobs that match this search arrive by email. Change it under Settings, Email preferences." : body.state === "already" ? "The next one arrives Monday morning." : "Your first email arrives Monday morning.";
      done.querySelector<HTMLElement>("[data-email-reset]")!.hidden = true;
    } else {
      title.textContent = "Check your inbox";
      text.textContent = `We sent a confirmation link to ${email}. Nothing is sent until you click it.`;
    }
    form.hidden = true;
    done.hidden = false;
    done.setAttribute("tabindex", "-1");
    done.focus({ preventScroll: true });
  } catch {
    show(MESSAGES.error);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
