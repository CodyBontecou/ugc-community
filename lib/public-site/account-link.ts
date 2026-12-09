// Browser-only. The site header's "Log in" link (#public-account, components/showcase/shell.tsx) becomes "Dashboard"
// when a session cookie is present and the session checks out. Shared by the Worker pages (browser.ts) and Next pages.
export function showAccountLink(doc: Document = document) {
  if (!doc.cookie.split(";").some(c => /^(?:__Secure-)?better-auth\.session_token=/.test(c.trim()))) return;
  void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" }).then(r => r.ok ? r.json() : null).then(session => {
    const link = doc.querySelector<HTMLAnchorElement>("#public-account");
    if (link && session?.user) { link.href = "/dashboard"; link.textContent = "Dashboard"; link.setAttribute("aria-label", "Open your dashboard"); }
  }).catch(() => {});
}
