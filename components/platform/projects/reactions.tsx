"use client";

/* "Emoji reactions" from Bencho (bencho.dev/licence, MIT), in our clothes: the picker, the emoji's own way of arriving, the
   flight to the chip and the count that rolls are theirs. Ours: who reacted is given to it, so both sides see the same
   chips; the picker opens beside the button, because a line of history is longer than a row of emoji. */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Feeling } from "@/lib/platform/desk";
import { cn } from "@/lib/utils";
import { Glyph, glyphs } from "./glyph";
import "./reactions.css";

const emoji = [
  { e: "👍", label: "Good", k: "nod" },
  { e: "🎉", label: "Celebrate", k: "confetti" },
  { e: "❤️", label: "Love it", k: "beat" },
  { e: "👀", label: "Looking", k: "glance" },
  { e: "🔥", label: "Fire", k: "flicker" },
  { e: "🚀", label: "Ship it", k: "launch" },
] as const;
const SIZE = 36;
const spring = { type: "spring" as const, bounce: 0.25, duration: 0.42 };

function Emo({ e, play }: { e: string; play: boolean }) {
  const k = emoji.find((x) => x.e === e)?.k ?? "nod";
  return (
    <i className="rxn-p" data-k={k} data-play={play || undefined}>
      {e}
      {play && k === "confetti" && (
        <span className="rxn-bits" aria-hidden>
          {[0, 60, 120, 180, 240, 300].map((a, i) => (
            <b key={a} style={{ "--a": `${a + 15}deg`, "--c": ["#8ff0c8", "#e4f58a", "#ffd27a", "#ed7338", "#9bbfd3", "#8ff0c8"][i] } as CSSProperties} />
          ))}
        </span>
      )}
    </i>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="rxn-count" aria-hidden>
      {String(n).split("").map((d, i, all) => (
        <span key={all.length - i} className="rxn-col">
          <span className="rxn-strip" style={{ transform: `translateY(${-Number(d) * 1.4}em)` }}>
            {"0123456789".split("").map((x) => <span key={x}>{x}</span>)}
          </span>
        </span>
      ))}
    </span>
  );
}

type Flight = { e: string; fx: number; fy: number; tx: number; ty: number };

export function Reactions({ under = false, on, me, nameOf, onToggle }: { /** on a phone they stand under the words, so the picker opens the other way */ under?: boolean; on: readonly Feeling[]; me: string; nameOf: (id: string) => string; onToggle: (emoji: string, on: boolean) => void }) {
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const from = useRef<{ e: string; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        setOpen(false);
        opener.current?.focus();
      } else if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", away);
    };
  }, [open]);

  const local = (el: Element) => {
    const [a, b] = [el.getBoundingClientRect(), root.current!.getBoundingClientRect()];
    return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
  };
  const play = (e: string) => {
    setLanded(e);
    window.setTimeout(() => setLanded((x) => (x === e ? null : x)), 700);
  };
  const pick = (e: string, el: Element) => {
    setOpen(false);
    opener.current?.focus({ preventScroll: true });
    if (on.some((f) => f.emoji === e && f.who.includes(me))) return;
    if (!still) from.current = { e, ...local(el) };
    onToggle(e, true);
  };
  // the chip is laid out by now: its place is where the emoji lands
  useLayoutEffect(() => {
    const f = from.current;
    const chip = f && root.current?.querySelector(`[data-emoji="${f.e}"] .rxn-chip-e`);
    if (!f || !chip) return;
    from.current = null;
    const to = local(chip);
    setFlight({ e: f.e, fx: f.x, fy: f.y, tx: to.x, ty: to.y });
  }, [on]);

  return (
    <span ref={root} className="relative inline-flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <AnimatePresence initial={false} mode="popLayout">
        {on.map((f) => {
          const mine = f.who.includes(me);
          return (
            <motion.button
              key={f.emoji}
              layout
              type="button"
              data-emoji={f.emoji}
              aria-pressed={mine}
              aria-label={`${f.emoji} from ${f.who.map(nameOf).join(", ")}`}
              title={f.who.map(nameOf).join(", ")}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1, transition: spring }}
              exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.16 } }}
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                if (!mine) play(f.emoji);
                onToggle(f.emoji, !mine);
              }}
              className={cn("flex h-6 items-center gap-1 rounded-full pl-1.5 pr-2 text-[12px] font-medium", mine ? "bg-ink text-noir" : "bg-raised-hover text-ink-1")}
            >
              <span className={cn("rxn-chip-e", flight?.e === f.emoji && "opacity-0")}>
                <Emo e={f.emoji} play={landed === f.emoji} />
              </span>
              <Count n={f.who.length} />
            </motion.button>
          );
        })}
      </AnimatePresence>
      <button ref={opener} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="React" className={cn("grid size-7 place-items-center rounded-full text-faint transition-[opacity,color] duration-150 hover:text-ink focus-visible:opacity-100 group-hover/line:opacity-100 max-md:opacity-60 md:opacity-0", open && "text-ink opacity-100!")}>
        <Glyph d={glyphs.smile} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.span
            role="group"
            aria-label="Reactions"
            initial={{ opacity: 0, width: 28 }}
            animate={{ opacity: 1, width: emoji.length * SIZE + 8 }}
            exit={{ opacity: 0, width: 28, transition: { duration: 0.14 } }}
            transition={{ type: "spring", bounce: 0.2, duration: 0.28 }}
            className={cn("absolute right-0 top-1/2 z-10 flex h-11 -translate-y-1/2 items-center overflow-hidden rounded-full bg-[#2b2b2b] px-1", under && "max-sm:left-0 max-sm:right-auto")}
          >
            {emoji.map((m, i) => (
              <motion.button
                key={m.e}
                type="button"
                aria-label={m.label}
                title={m.label}
                initial={{ opacity: 0, y: still ? 0 : 8, scale: 0.5 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { ...spring, delay: 0.02 + i * 0.018 } }}
                whileHover={still ? undefined : { scale: 1.22 }}
                onClick={(e) => pick(m.e, e.currentTarget)}
                className="grid size-9 shrink-0 place-items-center text-[19px] leading-none"
              >
                {m.e}
              </motion.button>
            ))}
          </motion.span>
        )}
      </AnimatePresence>
      {/* its own presence: a row that was here at the start skips its entrance, and everything in it would too */}
      <AnimatePresence>
      {flight && (
        <motion.span
          className="rxn-fly"
          aria-hidden
          initial={{ x: flight.fx, y: flight.fy, scale: 1.4 }}
          animate={{ x: [flight.fx, (flight.fx + flight.tx) / 2, flight.tx], y: [flight.fy, Math.min(flight.fy, flight.ty) - 38, flight.ty], scale: [1.4, 1.2, 0.72], rotate: [0, -14, 0] }}
          transition={{ duration: 0.55, ease: [0.35, 0, 0.3, 1], times: [0, 0.45, 1] }}
          onAnimationComplete={() => {
            play(flight.e);
            setFlight(null);
          }}
        >
          {flight.e}
        </motion.span>
      )}
      </AnimatePresence>
    </span>
  );
}
