"use client";
import { useEffect } from "react";

/** Installs the sign-up form handler (lib/email-list/enhance.ts) once for the Next app. Renders nothing. */
export function EmailSignupScript() {
  useEffect(() => { void import("@/lib/email-list/enhance").then(({ installEmailSignups }) => installEmailSignups()); }, []);
  return null;
}
