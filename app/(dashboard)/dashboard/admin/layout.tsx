import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/admin";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();

  if (!session || !isAdmin(session.user.email)) {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-[family-name:var(--font-display)] text-warm-gray-900">
          Admin Panel
        </h1>
        <p className="mt-1 text-warm-gray-500">
          Review job listings and manage the community
        </p>
      </div>

      <nav aria-label="Admin sections" className="flex flex-wrap gap-x-6 gap-y-2">
        <a href="/dashboard/admin/opportunities" className="text-sm text-warm-gray-700 underline underline-offset-4">Job review →</a>
        <a href="/dashboard/admin/spaces" className="text-sm text-warm-gray-700 underline underline-offset-4">Custom spaces →</a>
        <a href="/dashboard/admin/community" className="text-sm text-warm-gray-700 underline underline-offset-4">Community reports →</a>
        <a href="/dashboard/admin/invites" className="text-sm text-warm-gray-700 underline underline-offset-4">Invites →</a>
        <a href="/dashboard/admin/email" className="text-sm text-warm-gray-700 underline underline-offset-4">Monday emails →</a>
        <a href="/dashboard/admin/analytics" className="text-sm text-warm-gray-700 underline underline-offset-4">Product analytics →</a>
        <a href="/dashboard/admin/featured" className="text-sm text-warm-gray-700 underline underline-offset-4">Featured listings →</a>
        <a href="/dashboard/admin/experiments" className="text-sm text-warm-gray-700 underline underline-offset-4">Design experiment →</a>
      </nav>

      {children}
    </div>
  );
}
