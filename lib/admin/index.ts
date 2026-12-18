/**
 * Check if a user email has admin privileges
 * Reads from ADMIN_EMAILS environment variable (comma-separated)
 */
export function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const adminEmails = process.env.ADMIN_EMAILS?.split(",").map((e) => e.trim().toLowerCase()) || [];
  return adminEmails.includes(email.toLowerCase());
}

/**
 * The site's own team, for analytics: an admin, or a plus-address alias of an admin's email (e.g. the QA account
 * name+ugc-qa@domain for admin name@domain). Never grants admin access; use isAdmin for that.
 */
export function isStaff(email: string | null | undefined): boolean {
  if (!email) return false;
  return isAdmin(email) || isAdmin(email.replace(/\+[^@]*@/, "@"));
}

/**
 * User status types
 */
export type UserStatus = "active" | "suspended" | "banned";

/**
 * Check if a user status allows access to the dashboard
 */
export function canAccessDashboard(status: UserStatus): boolean {
  return status === "active";
}
