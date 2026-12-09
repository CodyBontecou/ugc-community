"use client";
import { useEffect } from "react";
import { installDialogs } from "@/lib/public-site/dialogs";

/** Dialog openers and share buttons on Next pages (lib/public-site/dialogs.ts; the Worker's pages load it from browser.ts). */
export function DialogScript() {
  useEffect(() => installDialogs(), []);
  return null;
}
