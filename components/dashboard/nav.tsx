"use client";

import { AvatarImage } from "@/components/avatar-image";
import { useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LogOut,
  User,
  ChevronDown,
  Shield,
  Briefcase,
  Settings,
  LayoutDashboard,
  Plus,
  Search,
  Users,
  Home,
  Bookmark,
  Clapperboard,
  BadgeCheck,
  ChartNoAxesColumn,
} from "lucide-react";
import { signOut } from "@/lib/auth/client";

interface DashboardNavProps {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
  };
  isAdmin?: boolean;
  /** The dashboard the user picked; null until they pick (then both sides show). */
  role?: "creator" | "brand" | null;
}

const dashboardItem = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };
const profileItem = { href: "/apply-profile", label: "Creator profile", icon: User };
const browseJobsItem = { href: "/jobs", label: "Browse jobs", icon: Search };
const creatorItems = [
  profileItem,
  { href: "/dashboard/portfolio", label: "Portfolio", icon: Clapperboard },
  { href: "/dashboard/verified", label: "Verified work", icon: BadgeCheck },
  { href: "/dashboard/analytics", label: "Analytics", icon: ChartNoAxesColumn },
  browseJobsItem,
  { href: "/dashboard/saved", label: "Saved jobs", icon: Bookmark },
];
const brandItems = [
  { href: "/dashboard/postings", label: "Your postings", icon: Briefcase },
  { href: "/post-job", label: "Post a job", icon: Plus },
  { href: "/ugc-creators", label: "Browse creators", icon: Users },
];

function navItemsFor(role: DashboardNavProps["role"]) {
  if (role === "creator") return [dashboardItem, ...creatorItems];
  if (role === "brand") return [dashboardItem, ...brandItems];
  return [dashboardItem, profileItem, brandItems[0], browseJobsItem];
}

export function DashboardNav({ user, isAdmin = false, role = null }: DashboardNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  let allNavItems = navItemsFor(role);
  if (isAdmin) {
    allNavItems = [
      ...allNavItems,
      { href: "/dashboard/admin", label: "Admin", icon: Shield },
    ];
  }

  // The creator links need about 1100px in one row; below that they live in the account menu, like on a phone.
  const wide = role === "creator";
  const handleSignOut = async () => {
    await signOut();
    router.push("/");
    router.refresh();
  };

  const isActive = (href: string) => href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
  const menuItem = "flex min-h-11 items-center gap-2.5 rounded-[6px] px-3 text-sm text-warm-gray-900 hover:bg-peach-100";

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {/* Desktop links */}
      <nav aria-label="Dashboard" className={`hidden min-w-0 flex-1 items-center gap-0.5 ${wide ? "min-[1120px]:flex" : "md:flex"}`}>
        {allNavItems.map(item => (
          <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}
            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-[6px] text-warm-gray-600 ${wide ? "px-2 text-[13px] xl:px-2.5 xl:text-sm" : "px-2.5 text-sm"} hover:bg-peach-100 hover:text-warm-gray-900 aria-[current=page]:bg-peach-100 aria-[current=page]:font-medium aria-[current=page]:text-warm-gray-900`}>
            {item.label}
          </Link>
        ))}
      </nav>

      {/* Account menu */}
      <div className="relative ml-auto">
        <button onClick={() => setIsOpen(!isOpen)} aria-label="Account menu" aria-expanded={isOpen} aria-controls="dashboard-account-menu"
          className="flex h-9 items-center gap-2 rounded-[6px] border border-field-line bg-surface pl-1 pr-2.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">
          {user.image ? (
            <AvatarImage size={28} src={user.image} alt="" className="size-7 rounded-full" />
          ) : (
            <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full sunset-fill text-[13px] font-semibold text-on-ink">{user.name?.charAt(0) || "U"}</span>
          )}
          <span className="hidden max-w-[120px] truncate sm:inline">{user.name?.split(/\s+/)[0]}</span>
          <ChevronDown size={14} aria-hidden="true" className={`text-warm-gray-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>

        <AnimatePresence>
          {isOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.14, ease: "easeOut" }}
                id="dashboard-account-menu" className="absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-[12px] border border-field-line bg-surface p-1.5 shadow-lg">
                <div className="border-b border-field-line px-3 pb-2.5 pt-1.5">
                  <p className="truncate text-sm font-medium text-warm-gray-900">{user.name}</p>
                  <p className="truncate text-xs text-warm-gray-600">{user.email}</p>
                </div>
                <div className={`border-b border-field-line py-1 ${wide ? "min-[1120px]:hidden" : "md:hidden"}`}>
                  {allNavItems.map(item => (
                    <Link key={item.href} href={item.href} onClick={() => setIsOpen(false)} aria-current={isActive(item.href) ? "page" : undefined} className={`${menuItem} aria-[current=page]:bg-peach-100`}>
                      <item.icon size={16} aria-hidden="true" className="text-warm-gray-500" />{item.label}
                    </Link>
                  ))}
                </div>
                <div className="py-1">
                  <Link href="/dashboard/settings" onClick={() => setIsOpen(false)} className={menuItem}><Settings size={16} aria-hidden="true" className="text-warm-gray-500" />Settings</Link>
                  <Link href="/" onClick={() => setIsOpen(false)} className={menuItem}><Home size={16} aria-hidden="true" className="text-warm-gray-500" />ugc.community home</Link>
                </div>
                <div className="border-t border-field-line pt-1">
                  <button onClick={handleSignOut} className={`${menuItem} w-full text-[#C4262F] dark:text-[#FF8A8F]`}><LogOut size={16} aria-hidden="true" />Sign out</button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
