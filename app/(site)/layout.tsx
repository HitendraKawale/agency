import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Realtime } from "@/components/realtime/realtime";
import { CursorSynth } from "@/components/sound/cursor-synth";

// The marketing site only: Lenis smooth scroll, the live visitor cursors and the cursor synth.
// /admin and /c sit outside this group so none of it mounts in the dashboards.
export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <SmoothScroll />
      <Realtime />
      <CursorSynth />
    </>
  );
}
