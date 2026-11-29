"use client";

// Client wall after basement's (reference/basement/home.png): a quiet grey heading, logos in one soft
// grey, tiles two px apart. Their tiles are hairline frames; ours are a tone up from the ground, so the
// grid shows without a line. The wall runs the panel's full width; the heading keeps the text indent.
//
// basement's hover, measured on basement.studio frame by frame: the heading's last word leaves 10px up
// as it fades (about 200ms), then the hovered client's name comes up from 10px below in white, one
// word at a time (Motion's AnimatePresence, mode "wait"). Leaving the wall brings the word back.
// basement follows the name with a north-east arrow; we leave it out. Each tile opens our case study.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState, type FocusEvent } from "react";
import { home } from "@/content/home";
import { vars } from "@/lib/utils";
import s from "./trusted.module.css";

const COLS = 5;
// tiles reveal in rows, left to right
const delay = (i: number) => (0.15 + (i % COLS) * 0.07 + Math.floor(i / COLS) * 0.1).toFixed(2);

export function Trusted() {
  const { title, clients } = home.trusted;
  const [lead, word] = title;
  const [name, setName] = useState<string | null>(null);
  const reduced = useReducedMotion();

  // focus moving to another tile keeps a name; leaving the wall clears it
  const onBlur = (e: FocusEvent<HTMLUListElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setName(null);
  };

  return (
    <section className={s.trusted} aria-labelledby="trusted-title">
      <div className="grid-12">
        <h2 className="s-title in" id="trusted-title" aria-label={`${lead} ${word}`} data-reveal="fade">
          {lead}{" "}
          <span className="inline-block">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={name ?? word}
                className={name ? "inline-block text-ink" : "inline-block"}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }}
              >
                {name ?? word}
              </motion.span>
            </AnimatePresence>
          </span>
        </h2>
      </div>
      <ul className={s.wall} onPointerLeave={() => setName(null)} onBlur={onBlur}>
        {clients.map((c, i) => (
          <li key={c.src} data-reveal="fade" data-delay={delay(i)}>
            <Link
              href={`/showcase/${c.slug}`}
              aria-label={c.name}
              className={c.kind === "organic" ? s.organic : undefined}
              onPointerEnter={() => setName(c.name)}
              onFocus={() => setName(c.name)}
            >
              {c.kind === "official" && (
                <span className={`${s.official} ${s[c.variant]}`}>
                  <img src={c.src} alt="" />
                  <span>{c.lines.map((l, j) => <span key={l}>{j > 0 && <br />}{l}</span>)}</span>
                </span>
              )}
              {c.kind === "logo" && (
                <img
                  src={c.src}
                  alt=""
                  style={vars({ "--a": c.aspect }, "height" in c ? { height: `calc(${c.height}px / sqrt(${c.aspect}))` } : undefined)}
                />
              )}
              {c.kind === "organic" && (
                <>
                  <img src={c.src} alt="" />
                  <span>{c.lines.map((l, j) => <span key={l}>{j > 0 && <br />}{l}</span>)}</span>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
