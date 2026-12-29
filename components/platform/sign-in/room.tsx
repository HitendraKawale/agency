"use client";

// Signing in is the /contact form with other questions: the same corner title, line, answer, buttons and motion
// (components/ui/lines.tsx). Each step is one line; what was answered stays above it, faded.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { place, reveal, WORD, Words } from "@/components/ui/lines";
import { useStill } from "@/components/ui/use-still";
import { cn } from "@/lib/utils";
import { useLeave } from "./leave";

export type Line = {
  key: string;
  line: ReactNode;
  /** under the line, and all that stays of it once it is passed */
  answer?: ReactNode;
  /** the buttons */
  row?: ReactNode;
  /** false while the line is being written: its answer and buttons wait for the end of it */
  written?: boolean;
  /** something said, not asked: white, like the contact form's thank-you */
  says?: boolean;
};

type RoomProps = {
  lines: Line[];
  at: number;
  /** the line before, still in sight above; null when there is none worth showing */
  before?: number | null;
  /** go back to the line before by pressing it */
  onBefore?: () => void;
  /** speaks up under the buttons: what went wrong and what to do about it */
  note: string | null;
  /** the badge, once they are in: it has the window, and the words keep out of its way */
  aside?: ReactNode;
  /** they are in, and the app is on its way */
  going: boolean;
  /** the corner title; the returning-client page (app/(platform)/request) says "Your request" */
  title?: string;
} & Omit<ComponentProps<"main">, "className" | "children" | "title">;

export function Room({ lines, at, before = null, onBefore, note, aside, going, title = "Sign in", ...main }: RoomProps) {
  const reduced = useStill();
  const room = useRef<HTMLElement>(null);
  const said = useRef<(HTMLDivElement | null)[]>([]);
  const [heights, setHeights] = useState<number[]>([]);
  useLeave(room, going);

  // every line's height, kept current as it is written and as the window changes
  useLayoutEffect(() => {
    const measure = () => setHeights(said.current.map((el) => el?.offsetHeight ?? 0));
    measure();
    const observer = new ResizeObserver(measure);
    said.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [lines.length]);

  // a new line, once written, is ready to be answered: the pick, its field, or the link to the inbox; else the line itself has the focus
  const written = lines[at]?.written ?? true;
  const answers = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!written) return;
    // looked for when the time comes: on arrival, what was remembered is picked in between
    const timer = setTimeout(() => (answers.current[at]?.querySelector<HTMLElement>("[data-focus], input, a") ?? said.current[at])?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(timer);
  }, [at, written]);

  // under the options, in a short window, it would go unseen
  const speaks = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (note) speaks.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [note, reduced]);

  return (
    // the script beside the form writes on this element before React arrives (remembered.ts)
    <main ref={room} id="si-room" className="group/si fixed inset-0 z-10 overflow-x-hidden overflow-y-auto bg-noir font-sans text-ink" suppressHydrationWarning {...main}>
      {aside}
      <div className={cn("page pt-[22px] max-[760px]:pt-4", aside && "pointer-events-none relative")}>
        <div className="grid-12 min-h-[calc(100svh-22px)] content-start max-[760px]:min-h-[calc(100svh-16px)]">
          <h1 className="s-title">{title}</h1>
          <div className="relative col-[1/span_10] mt-[min(290px,34svh)] pb-10 [clip-path:inset(-170px_-100vw_-100vw_-100vw)] max-[760px]:col-[1/-1] max-[760px]:mt-[min(150px,34svh)] max-[760px]:[clip-path:inset(-110px_-100vw_-100vw_-100vw)]">
            {lines.map(({ key, line, answer, row, says, written = true }, i) => {
              const d = i === at ? 0 : i === before ? -1 : i < at ? -2 : 1;
              const back = d === -1 && onBefore;
              return (
                <div
                  key={key}
                  ref={(el) => {
                    answers.current[i] = el;
                  }}
                  inert={d !== 0 && !back}
                  aria-hidden={d !== 0}
                  className={cn("inset-x-0 top-0", d === 0 ? "relative" : "pointer-events-none absolute", d === 0 && aside && "max-w-[60vw] [@media(max-width:760px)_and_(min-height:501px)]:max-w-none [@media(max-width:760px)_and_(min-height:501px)]:pt-[calc(min(84px,10dvh)+min(290px,40dvh)-126px)]")}
                >
                  <div
                    tabIndex={-1}
                    ref={(el) => {
                      said.current[i] = el;
                    }}
                    onPointerDown={back ? (e) => (e.preventDefault(), back()) : undefined}
                    className={cn("outline-none!", back && "pointer-events-auto cursor-pointer")}
                    style={place(d, heights[i] ?? 0, heights[at] ?? 0, reduced)}
                  >
                    {/* the line before shows only its answer: its question, cut off under the title, would read as a smudge */}
                    <div className={cn("big-type transition-opacity duration-[450ms]", says ? "text-ink" : "text-ink-3", d === -1 && answer && "opacity-0")}>{line}</div>
                    {answer && (
                      <div inert={d !== 0} style={reveal(written, reduced)}>
                        {answer}
                      </div>
                    )}
                  </div>
                  {row && (
                    <div inert={d !== 0 || !written} className="pointer-events-auto mt-10 flex w-fit flex-wrap items-center gap-x-5 gap-y-3 max-[760px]:gap-x-2.5 text-[16px] leading-[1.25] tracking-[-0.01em] text-ink-3" style={d === 0 ? reveal(written, reduced) : { opacity: 0, visibility: "hidden" }}>
                      {row}
                    </div>
                  )}
                </div>
              );
            })}
            {/* always here, so it is always read out */}
            <p ref={speaks} id="si-note" role="status" className="scroll-mb-4 mt-6 min-h-[1.25em] max-w-[60ch] text-[16px] leading-[1.25] tracking-[-0.01em] text-ink-1">
              {note}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

/** `text` written out word by word, from the start again for each new `run`; null writes nothing. */
export function useWritten(text: string, run: number | null): { line: ReactNode; written: boolean } {
  const reduced = useStill();
  const total = text.split(" ").length;
  const [said, setSaid] = useState<{ run: number | null; words: number }>({ run: null, words: 0 });
  useEffect(() => {
    if (run === null) return;
    let words = reduced ? total : 0;
    const say = () => {
      setSaid({ run, words: Math.min(++words, total) });
      if (words >= total) clearInterval(timer);
    };
    const timer = setInterval(say, reduced ? 0 : WORD);
    return () => clearInterval(timer);
  }, [run, total, reduced]);
  const words = said.run === run && run !== null ? said.words : 0;
  return {
    line: (
      <>
        {/* read out whole, not a word at a time: it names the field under it, which has the focus when it is written */}
        <span className="sr-only">{run === null ? "" : text}</span>
        <span aria-hidden key={run}>
          <Words text={text.split(" ").slice(0, words).join(" ")} />
        </span>
      </>
    ),
    written: words >= total,
  };
}

/** One of the ways on: the site's quiet button, its label dim until pressing it would work, then striking like a tube. */
export function Way({ children, ready = true, busy, className, ...rest }: { children: string; ready?: boolean; busy?: string | false; className?: string } & Pick<ComponentProps<"button">, "type" | "form" | "onClick" | "aria-disabled">) {
  return (
    <Button
      variant="quiet"
      className={cn(siteButton, !ready && "text-ink-4", className)}
      label={
        <span key={String(ready)} className={cn("tube", ready && "tube-on")}>
          {busy || children}
        </span>
      }
      {...rest}
    />
  );
}

/** The site's button inside the platform, whose own focus corners and tighter spacing it would take on. */
export const siteButton = "max-[760px]:px-[14px] tracking-[-0.025em] focus-visible:rounded-[8px]!";
export const textButton = "cursor-pointer text-ink-3 transition-colors hover:text-ink-1";
