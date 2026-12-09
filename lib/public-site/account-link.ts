import { accountLabel } from "../auth/account-label";

// Browser-only. The site header's "Log in" link (#public-account, components/showcase/shell.tsx) becomes the signed-in
// user's name, linking to their dashboard. Shared by the Worker pages (browser.ts) and Next pages (rail-script.tsx).
// The session cookie is HttpOnly, so script can't tell whether there is one: the Worker marks the link data-session="0"
// when the request had none, which skips the lookup; Next pages leave it unmarked and always ask.
export function showAccountLink(doc: Document = document) {
  const link = doc.querySelector<HTMLAnchorElement>("#public-account");
  if (!link || link.dataset.session === "0") return;
  void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" }).then(r => r.ok ? r.json() : null).then(session => {
    if (!session?.user) return;
    link.href = "/dashboard"; link.setAttribute("aria-label", "Open your dashboard");
    const label = link.querySelector("span") || link; label.textContent = accountLabel(session.user);
  }).catch(() => {});
}
