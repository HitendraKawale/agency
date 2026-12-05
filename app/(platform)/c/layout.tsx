import type { Metadata } from "next";

export const metadata: Metadata = { title: { template: "%s · Blank", default: "Your project · Blank" } };

/** The client's pages: one column on the ground, a phone's width, centred on a wider screen. */
export default function PortalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="pf-c">{children}</div>;
}
