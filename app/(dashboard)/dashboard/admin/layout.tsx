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

      <a href="/dashboard/admin/opportunities" className="inline-block text-sm text-warm-gray-700 underline underline-offset-4">Job review →</a>

      <a href="/dashboard/admin/spaces" className="inline-block text-sm text-warm-gray-700 underline underline-offset-4">Custom spaces →</a>

      <a href="/dashboard/admin/email" className="inline-block text-sm text-warm-gray-700 underline underline-offset-4">Monday emails →</a>

      <a href="/dashboard/admin/analytics" className="inline-block text-sm text-warm-gray-700 underline underline-offset-4">Product analytics →</a>

      <a href="/dashboard/admin/experiments" className="inline-block text-sm text-warm-gray-700 underline underline-offset-4">Design experiment →</a>

      {children}
    </div>
  );
}
