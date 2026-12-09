import type { ReactNode } from "react";
import { Shell } from "@/components/showcase/shell";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { ShowcaseScript } from "@/components/showcase/rail-script";

/**
 * The two page frames, so every page looks like the homepage:
 * - SitePage: browse and reading pages (categories, creators, companies, guides, about). The site header (the
 *   homepage's, components/showcase/shell.tsx), the page in a max-w-5xl column, the site footer inside it.
 * - FormPage: forms, checkout and account pages (post a job, advertise, apply, sign-in, profile editor). The logo and
 *   three links on top, a slim footer below, so nothing pulls people away mid-form.
 */

/** Browse and reading pages: `children` are the page's sections; the footer is added. */
export function SitePage({ children }: { children: ReactNode }) {
  return <><Shell>
    <div className="mx-auto max-w-5xl @container px-4 pb-8 pt-6">
      {children}
      <ShellFooter />
    </div>
  </Shell><ShowcaseScript /></>;
}

export { FormPage, PageHeader, SlimFooter } from "@/components/showcase/form-page";
