import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { geistMonoUi } from "@/components/platform/fonts";
import { platformHidden } from "@/lib/platform/gate";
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

/** The platform root: the scoped tokens, the mono font, the motion values and the dark ground (noir only). */
export default function PlatformLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (platformHidden) notFound();
  return (
    <div className={`pf pf-root ${geistMonoUi.variable}`} style={vars(motionVars)}>
      {children}
    </div>
  );
}
