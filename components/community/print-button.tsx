"use client";
import { Printer } from "lucide-react";

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="primary-action inline-flex h-10 items-center gap-2 rounded-[8px] px-4 text-sm font-semibold"><Printer size={15} aria-hidden="true" />Print or save as PDF</button>;
}
