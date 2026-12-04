import { Geist_Mono } from "next/font/google";
import { vars } from "@/lib/utils";
import { motionVars } from "@/lib/platform/motion";

// The site loads Geist Mono at 600 only (the machine view). The platform's key hints and amounts use 400 and
// 500, so it loads the variable font under its own name. Only the platform layout pays for it.
export const geistMonoUi = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono-ui" });

/**
 * Props for anything Base UI portals out of the platform root (tooltips, menus, popovers). A portal sits
 * under <body>, so it needs the root's class (for the scoped tokens and the mono font), the motion vars again,
 * and `pf-layer` to sit above the sticky group headers.
 */
export const pfPortal = { className: `pf pf-layer ${geistMonoUi.variable}`, style: vars(motionVars) };
