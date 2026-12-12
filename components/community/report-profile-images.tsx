"use client";
import { useState } from "react";
import { Flag } from "lucide-react";
import { ReportDialog, reportData } from "./profile-portfolio";

/** A quiet "Report photo or header" link on a profile that has either. `file` is one of the image file names. */
export function ReportProfileImages({ file, name }: { file: string; name: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} {...reportData("profile_images", file, "Report profile images", `${name}’s profile photo or header image`)} className="inline-flex min-h-8 items-center gap-1 text-xs text-warm-gray-500 hover:text-warm-gray-900 hover:underline">
      <Flag size={12} aria-hidden="true" className="shrink-0" />Report photo or header</button>
    {open && <ReportDialog subjectType="profile_images" subjectId={file} heading="Report profile images" context={`${name}’s profile photo or header image`} onClose={() => setOpen(false)} />}
  </>;
}
