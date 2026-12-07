import type { ReactNode } from "react";
import { Shell } from "@/components/showcase/rail";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { PageHeader } from "@/components/showcase/form-page";
import { boardBindings } from "@/lib/job-board/access";
import { showcaseData } from "@/lib/public-site/feed";

/**
 * The two page frames of the TrustMRR redesign (2026-12-07), so every page looks like the homepage:
 * - RailPage: browse and reading pages (categories, creators, companies, guides, about). The fixed rails with the
 *   Featured listings, the page in the center column, the site footer inside it.
 * - FormPage: forms, checkout and account pages (post a job, advertise, apply, sign-in, profile editor). No rails, so
 *   nothing pulls people away mid-form: the logo and three links on top, a slim footer below.
 */

/** Browse and reading pages: rails plus the center column. `children` are the page's sections; the footer is added. */
export async function RailPage({ children, total }: { children: ReactNode; total?: number }) {
  const shown = await boardBindings().then(({ JOB_BOARD }) => showcaseData(JOB_BOARD, false)).catch(() => null);
  return <><Shell pool={shown?.pool || null}>
    <div className="mx-auto max-w-5xl @container px-4 pb-8">
      <PageHeader />
      {children}
      <ShellFooter total={total} />
    </div>
  </Shell><ShowcaseScript /></>;
}

export { FormPage, PageHeader, SlimFooter } from "@/components/showcase/form-page";
