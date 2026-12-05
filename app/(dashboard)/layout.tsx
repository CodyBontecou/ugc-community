import { redirect } from "next/navigation";
import { BrandLink } from "@/components/brand-link";
import { getServerSession } from "@/lib/auth/session";
import { DashboardNav } from "@/components/dashboard/nav";
import { isAdmin, canAccessDashboard, type UserStatus } from "@/lib/admin";
import { authDb as db } from "@/lib/auth/db";
import { users } from "@/lib/auth/schema";
import { eq } from "drizzle-orm";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();

  if (!session) {
    redirect("/sign-in");
  }

  // Check user status to block suspended/banned users
  const user = await db
    .select({ status: users.status, role: users.role, roleChosenAt: users.roleChosenAt })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  const userStatus = (user[0]?.status || "active") as UserStatus;

  if (!canAccessDashboard(userStatus)) {
    redirect(`/account-suspended?status=${userStatus}`);
  }

  const userIsAdmin = isAdmin(session.user.email);
  // Nav follows the dashboard the user picked; until they pick, it shows both sides.
  const navRole = user[0]?.roleChosenAt && (user[0].role === "creator" || user[0].role === "brand") ? user[0].role : null;

  return (
    <div className="min-h-dvh bg-warm-white">
      <header className="sticky top-0 z-30 border-b border-field-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-6 px-4 sm:px-6 md:h-16">
          <BrandLink iconSize={28} className="text-[15px] tracking-[-0.01em]" />
          <DashboardNav user={session.user} isAdmin={userIsAdmin} role={navRole} />
        </div>
      </header>
      <div aria-hidden="true" className="h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)]" />
      <main className="mx-auto max-w-[1200px] px-4 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] pt-8 sm:px-6 sm:pt-10">
        {children}
      </main>
    </div>
  );
}
