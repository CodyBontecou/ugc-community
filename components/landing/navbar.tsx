"use client";
import dynamic from "next/dynamic";
import { NavbarView } from "./navbar-view";
const NavbarAccount = dynamic(() => import("./navbar-account"));
export function Navbar({ checkSession = true }: { checkSession?: boolean }) {
  return <NavbarView account={checkSession ? <NavbarAccount /> : <a href="/sign-in" className="inline-flex min-h-11 items-center justify-center rounded-[6px] px-2.5 text-sm text-warm-gray-600 hover:text-warm-gray-900">Log In</a>} />;
}
