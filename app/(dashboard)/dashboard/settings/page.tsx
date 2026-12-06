import { AvatarImage } from "@/components/avatar-image";
import { Suspense } from "react";
import Link from "next/link";
import { getServerSession } from "@/lib/auth/session";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { ArrowLeft, User } from "lucide-react";
import { RoleSwitch } from "@/components/dashboard/role-choice";
import { boardBindings } from "@/lib/job-board/access";
import { dashboardRole } from "@/lib/job-board/dashboard-role";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Settings - ugc.community",
  description: "Manage your account settings",
};

export const dynamic = "force-dynamic";

async function SettingsContent() {
  const session = await getServerSession();
  if (!session) return null;
  const role = await boardBindings().then(({ JOB_BOARD }) => dashboardRole(JOB_BOARD, session.user.id)).catch(() => null);

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="flex items-center gap-4">
        <Link
          href="/dashboard"
          aria-label="Back to dashboard"
          className="w-11 h-11 shrink-0 rounded-full bg-warm-gray-100 hover:bg-warm-gray-200 flex items-center justify-center text-warm-gray-600 transition-colors"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-3xl font-[family-name:var(--font-display)] text-warm-gray-900">
            Settings
          </h1>
          <p className="mt-1 text-warm-gray-500">
            Manage your account
          </p>
        </div>
      </div>

      {/* Account info */}
      <div className="bg-surface rounded-[var(--radius-xl)] border border-warm-gray-200 p-5 sm:p-6">
        <div className="flex items-center gap-4 mb-6">
          {session.user.image ? (
            <AvatarImage size={64}
              src={session.user.image}
              alt={session.user.name || ""}
              className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full"
            />
          ) : (
            <div className="w-12 h-12 sm:w-16 sm:h-16 shrink-0 rounded-full bg-gradient-to-br from-coral to-rose flex items-center justify-center text-white text-xl font-semibold">
              {session.user.name?.charAt(0) || <User size={24} />}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="break-words text-lg font-medium text-warm-gray-900">
              {session.user.name}
            </h2>
            <p className="break-all text-sm text-warm-gray-500">{session.user.email}</p>
          </div>
        </div>

        <div className="pt-4 border-t border-warm-gray-100">
          <p className="text-xs text-warm-gray-400 mb-4">
            Manage the creator details and work links you share with employers.
          </p>
          <Link
            href="/apply-profile"
            className="text-sm font-medium text-coral hover:text-coral-dark transition-colors"
          >
            Edit creator profile
          </Link>
        </div>
      </div>

      {/* Dashboard view (chosen during onboarding on /dashboard) */}
      {role?.role && (
        <div className="bg-surface rounded-[var(--radius-xl)] border border-warm-gray-200 p-5 sm:p-6">
          <h3 className="font-medium text-warm-gray-900 mb-2">Dashboard view</h3>
          <p className="text-sm text-warm-gray-500 mb-2">
            {role.role === "brand" ? "Your dashboard is set up for posting jobs and hiring creators." : "Your dashboard is set up for creators: your profile and applications."}
          </p>
          <RoleSwitch current={role.role} />
        </div>
      )}

      {/* Sign out */}
      <div className="bg-surface rounded-[var(--radius-xl)] border border-warm-gray-200 p-5 sm:p-6">
        <h3 className="font-medium text-warm-gray-900 mb-2">Sign Out</h3>
        <p className="text-sm text-warm-gray-500 mb-4">
          Sign out of your account on this device.
        </p>
        <SignOutButton />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="animate-pulse space-y-8 max-w-2xl mx-auto">
          <div className="h-12 bg-warm-gray-200 rounded w-1/4" />
          <div className="h-48 bg-warm-gray-200 rounded-[var(--radius-xl)]" />
          <div className="h-32 bg-warm-gray-200 rounded-[var(--radius-xl)]" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
