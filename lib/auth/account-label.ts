/** What the header shows for a signed-in user: their display name, else their account name, else "Dashboard". */
export function accountLabel(user: { displayName?: string | null; name?: string | null } | null | undefined): string {
  return (user?.displayName || "").trim() || (user?.name || "").trim() || "Dashboard";
}
