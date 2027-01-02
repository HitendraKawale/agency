import { Viewer } from "@/components/platform/viewer";
import type { Metadata } from "next";

export const metadata: Metadata = { title: { template: "%s · Blank", default: "Your project · Blank" } };

/** Time for a write to stay and send its email (lib/server/runtime.ts). */
export const maxDuration = 60;

/**
 * The client's pages: one column on the ground, a phone's width, centred on a wider screen. Each page checks who
 * is signed in itself (lib/auth/server.ts, requireViewer), since a layout doesn't run again between pages.
 */
export default function PortalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="pf-c"><Viewer>{children}</Viewer></div>;
}
