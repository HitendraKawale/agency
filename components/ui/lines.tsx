// One line at a time at big-type size: what the /contact form (components/contact) and signing in (components/platform/sign-in)
// are made of. The current line is sharp; the one before it is above at 20% with a 5px blur, fading out upward. It moves
// on creatoroly's curve over 0.6s, and whatever is new comes in with the homepage's fade.
import type { LucideIcon } from "lucide-react";
import { Fragment, type CSSProperties } from "react";

export const EASE = "cubic-bezier(.22,.8,.25,1)";
const NBSP = "\u00a0";
export const WORD = 70; // ms per word as a line is written out

// The homepage's "fade" (lib/motion/choreography.ts): from transparent, a 10px blur and 8px low,
// sharpening into place over 1.1s on the site's one curve (--ease-expo).
const EXPO = "cubic-bezier(.16,1,.3,1)";
export const FADE = `opacity 1.1s ${EXPO}, filter 1.1s ${EXPO}, translate 1.1s ${EXPO}`;

/** The big line that is asked, and the answer typed under it. */
export const answerType = "text-[clamp(40px,5.28vw,76px)] leading-[0.95] font-semibold tracking-[-0.04em] text-ink caret-ink";

/** Play the fade on an element as it mounts. A stable function, so React calls it on mount only. */
function fadeIn(el: HTMLElement | null) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [
      { opacity: 0, filter: "blur(10px)", translate: "0 8px" },
      { opacity: 1, filter: "blur(0px)", translate: "0 0" },
    ],
    { duration: 1200, easing: EXPO, fill: "backwards" },
  );
}

/** A line as word spans that each fade in as they arrive, like the homepage headline's words. */
export function Words({ text }: { text: string }) {
  if (!text) return NBSP;
  return text.split(" ").map((w, i) => (
    // spaces stay as text between the spans, so the line wraps as plain text would
    <Fragment key={i}>
      {i > 0 && " "}
      <span ref={fadeIn} className="inline-block">{w}</span>
    </Fragment>
  ));
}

export function Key({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <kbd aria-label={label} className="inline-grid size-[26px] place-items-center rounded-[6px] bg-raised font-sans text-ink-1">
      <Icon aria-hidden className="size-4" strokeWidth={2} />
    </kbd>
  );
}

/** How what is under a line (its field, its buttons) comes in once the line is written: the homepage fade. */
export const reveal = (on: boolean, reduced: boolean): CSSProperties => ({
  opacity: on ? 1 : 0,
  filter: on ? "none" : "blur(10px)",
  translate: on ? "0 0" : "0 8px",
  transition: reduced ? "none" : FADE,
});

/**
 * Where a line is: `d` lines from the current one. -1 is the one before, faded above; further back is gone, and what is still to
 * come waits below. `own` is its height and `current` the current line's.
 */
export function place(d: number, own: number, current: number, reduced: boolean): CSSProperties {
  const y = d === 0 ? 0 : d === -1 ? -(own + 36) : d < -1 ? -(own + 76) : current + 94;
  const seen = d === 0 || d === -1;
  return {
    transform: `translateY(${y}px)`,
    opacity: d === 0 ? 1 : d === -1 ? 0.2 : 0,
    filter: d === 0 ? "none" : `blur(${d === -1 ? 5 : 10}px)`,
    maskImage: d === -1 ? "linear-gradient(to top, #000 35%, transparent)" : undefined,
    visibility: seen ? "visible" : "hidden",
    transition: reduced ? "none" : `transform .6s ${EASE}, opacity .45s ease, filter .45s ease, visibility 0s linear ${seen ? "0s" : ".45s"}`,
  };
}
