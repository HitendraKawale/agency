import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { geistMonoUi } from "@/components/platform/fonts";
import { motionVars } from "@/lib/platform/motion";
import { vars } from "@/lib/utils";
import "@/components/platform/tokens.css";
import "@/components/platform/platform.css";
import "@/components/platform/motion.css";
import "@/components/platform/shell.css";

export const metadata: Metadata = {
  title: { template: "%s · Blank", default: "Blank" },
  robots: { index: false, follow: false },
};

// /admin and /c are being built against fixtures and have no sign-in yet, so they do not exist on the live
// site. Set PLATFORM_PREVIEW for a preview deployment that should show them.
const hidden = process.env.NODE_ENV === "production" && !process.env.PLATFORM_PREVIEW;

/** The platform root: the scoped tokens, the mono font, the motion values and the dark ground (noir only). */
export default function PlatformLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (hidden) notFound();
  return (
    <div className={`pf pf-root ${geistMonoUi.variable}`} style={vars(motionVars)}>
      {children}
    </div>
  );
}
