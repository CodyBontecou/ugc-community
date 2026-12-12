import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { PublicSpace } from "@/lib/job-board/spaces";
import type { ReportTarget } from "@/lib/job-board/space-report-reasons";
import { CustomSpaceFrame } from "./custom-space-frame";
import { ReportSpace } from "./report-space";
import { firstName } from "./creator-display";
import { CreatorProfileLayout, label, type CreatorProfileLayoutProps } from "./creator-profile-layout";

/** "<First>’s space": the creator's custom space in its sandboxed frame, with a way to report it. */
export function CreatorSpaceSection({ profile, space, reportTarget }: { profile: CreatorProfile; space: PublicSpace; reportTarget?: ReportTarget }) {
  const first = firstName(profile.name);
  return <section className="min-w-0"><h2 className={label}>{first}’s space</h2><CustomSpaceFrame title={`${profile.name}’s space`} html={space.html} css={space.css} videos={space.videos} />{reportTarget && <div className="mt-2"><ReportSpace target={reportTarget} name={first} /></div>}</section>;
}

/** A creator's profile as a full page, with their custom space (CreatorProfileLayout in ./creator-profile-layout). */
export function CreatorProfilePage({ space, reportTarget, ...props }: CreatorProfileLayoutProps & { space?: PublicSpace | null; reportTarget?: ReportTarget }) {
  return <CreatorProfileLayout {...props} spaceSection={space ? <CreatorSpaceSection profile={props.profile} space={space} reportTarget={reportTarget} /> : null} />;
}
