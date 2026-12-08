"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  { href: "/dashboard/admin", label: "People" },
  { href: "/dashboard/admin/opportunities", label: "Job review" },
  { href: "/dashboard/admin/featured", label: "Featured" },
  { href: "/dashboard/admin/spaces", label: "Spaces" },
  { href: "/dashboard/admin/community", label: "Reports" },
  { href: "/dashboard/admin/invites", label: "Invites" },
  { href: "/dashboard/admin/email", label: "Emails" },
  { href: "/dashboard/admin/live", label: "Live" },
  { href: "/dashboard/admin/analytics", label: "Analytics" },
  { href: "/dashboard/admin/experiments", label: "Experiments" },
];

/** Tab bar for the admin sections; the overview tab only matches its own path. */
export function AdminNav() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/dashboard/admin" ? pathname === href || pathname.startsWith("/dashboard/admin/users") : pathname.startsWith(href);

  return (
    <nav aria-label="Admin sections" className="-mx-4 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-warm-gray-200 px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1">
        {sections.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              aria-current={isActive(section.href) ? "page" : undefined}
              className="-mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm text-warm-gray-600 hover:text-warm-gray-900 aria-[current=page]:border-warm-gray-900 aria-[current=page]:font-medium aria-[current=page]:text-warm-gray-900"
            >
              {section.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
