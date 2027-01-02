"use client";

/* The "Budget donut" from Bencho (bencho.dev/licence, MIT), counting one price: what is paid, in the heat's green, and what
   remains, in black. When money comes in the green grows round the ring and the figure rolls. Plain SVG: a point at angle a, radius r and height z sits at
   (r cos, r sin x tilt - z). Walls first, far to near, then the tops, and the lifted slice last. Each slice has a
   lift, a hover, a drop and its share, integrated here on one frame loop that runs only while something moves. */
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { formatRupees } from "@/lib/platform/format";
import "./budget-donut.css";

/** the least of a ring, in degrees, that still has two rounded ends; anything smaller is left to the list */
const LEAST = 10;
const PLOT = 320;
const H = 204;
const CX = PLOT / 2;
const CY = H / 2;
const BIG = 130;
const HOLE = 0.68;
const TILT = 0.6;
const ROUND = 10;
/** air between two slices */
const GAP = 5;
const DEPTH = 24;
const LIFT_OUT = 16;
const LIFT_UP = 12;
/** px the slices fall from on first view */
const DROP = 46;
const TABLE = CY + DEPTH / 2;

const rad = (a: number) => ((a - 90) * Math.PI) / 180;
type Pt = [number, number];

/** A slice from above, clockwise. Each corner is a small circle touching both the arc and the cut. */
function outline(a0: number, a1: number, ri: number, ro: number, c: number): Pt[] {
  const off = GAP / 2 + c;
  const out: Pt[] = [];
  const bend = (x: number, y: number, rr: number, from: number, to: number, n: number) => {
    for (let k = 0; k <= n; k++) {
      const t = from + ((to - from) * k) / n;
      out.push([x + rr * Math.cos(t), y + rr * Math.sin(t)]);
    }
  };
  const [A, B, Q] = [rad(a0), rad(a1), Math.PI / 2];
  const [go, gi] = [Math.asin(off / (ro - c)), Math.asin(off / (ri + c))];
  const at = (t: number, rr: number): Pt => [rr * Math.cos(t), rr * Math.sin(t)];
  bend(...at(A + go, ro - c), c, A - Q, A + go, 6);
  bend(0, 0, ro, A + go, B - go, Math.ceil((a1 - a0) / 3));
  bend(...at(B - go, ro - c), c, B - go, B + Q, 6);
  bend(...at(B - gi, ri + c), c, B + Q, B - gi + Math.PI, 6);
  bend(0, 0, ri, B - gi, A + gi, Math.ceil((a1 - a0) / 3));
  bend(...at(A + gi, ri + c), c, A + gi - Math.PI, A - Q, 6);
  // where two bends meet the point is there twice, which would cut a wall in two
  return out.filter((p, k) => {
    const q = out[(k + 1) % out.length]!;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
  });
}

/** The stretches of an outline that face you: the ones running right to left. */
function facing(pts: Pt[]): Pt[][] {
  const n = pts.length;
  const runs: Pt[][] = [];
  const near = pts.map((p, k) => pts[(k + 1) % n]![0] < p[0] - 1e-6);
  const start = near.findIndex((v, k) => v && !near[(k + n - 1) % n]);
  for (let k = 0; k < n && start >= 0; k++) {
    const j = (start + k) % n;
    if (!near[j]) continue;
    if (!near[(j + n - 1) % n]) runs.push([pts[j]!]);
    runs.at(-1)!.push(pts[(j + 1) % n]!);
  }
  return runs;
}
const line = (pts: Pt[]) => pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L ");

type Spring = { x: number; v: number; to: number };
const at = (x: number) => (): Spring => ({ x, v: 0, to: x });

/** The figure in the middle: each digit that changes rolls to the next. */
function Figure({ v }: { v: string }) {
  return (
    <span className="bdg-roll" aria-hidden>
      {v.split("").map((c, i) => (
        <span key={v.length - i} className="bdg-wheel">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span key={c} className="bdg-digit" initial={{ y: "0.3em", opacity: 0 }} animate={{ y: "0em", opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1], delay: i * 0.02 }}>
              {c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

/** How much of a price is in, with the whole of it in the middle. Pick a side, on the ring or in the list, and it lifts out with its own figure; pick it again to put it back. */
export function BudgetDonut({ paidPaise, leftPaise, falls = false }: { paidPaise: number; leftPaise: number; /** the slices drop in when it is first seen; without it the ring is drawn from the first paint */ falls?: boolean }) {
  const parts = [
    { name: "Paid", paise: paidPaise },
    { name: "Remaining", paise: leftPaise },
  ];
  const share = paidPaise + leftPaise > 0 ? paidPaise / (paidPaise + leftPaise) : 0;
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const [sel, setSel] = useState<number | null>(null);
  const [, setFrame] = useState(0);
  /** drawn last: the lifted slice, and the one coming down until another is lifted, so it never sinks under its neighbours */
  const [top, setTop] = useState<number | null>(null);
  const [motionOf] = useState(() => ({ lift: parts.map(at(0)), hover: parts.map(at(0)), drop: parts.map(at(falls ? 1 : 0)), share: [share].map((x) => at(x)()) }));
  const raf = useRef(0);

  const kick = useCallback(() => {
    if (raf.current) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      let moving = false;
      const run = (s: Spring, k: number, c: number) => {
        // two half steps keep a stiff spring stable at 30fps
        for (let n = 0; n < 2; n++) {
          s.v += (-k * (s.x - s.to) - c * s.v) * (dt / 2);
          s.x += s.v * (dt / 2);
        }
        if (Math.abs(s.x - s.to) < 0.001 && Math.abs(s.v) < 0.001) Object.assign(s, { x: s.to, v: 0 });
        else moving = true;
      };
      motionOf.lift.forEach((s) => run(s, 320, 22));
      motionOf.hover.forEach((s) => run(s, 500, 40));
      motionOf.drop.forEach((s) => run(s, 260, 20));
      motionOf.share.forEach((s) => run(s, 60, 15.5)); // no overshoot: it never shows more than came in
      setFrame((f) => f + 1);
      raf.current = moving ? requestAnimationFrame(step) : 0;
    };
    raf.current = requestAnimationFrame(step);
  }, [motionOf]);

  // money came in, or a payment was taken back
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    motionOf.share.forEach((s) => {
      s.to = share;
      if (still) s.x = share;
    });
    kick();
  }, [motionOf, share, kick]);

  // first view: the slices fall into the ring one after another
  useEffect(() => {
    const el = root.current;
    if (!el || !falls) return;
    const timers: number[] = [];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      motionOf.drop.forEach((s, i) => {
        const land = () => {
          s.to = 0;
          if (still) s.x = 0;
          kick();
        };
        if (still) land();
        else timers.push(window.setTimeout(land, 80 + i * 90));
      });
    });
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [motionOf, falls, kick]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

  const pick = (i: number | null) => {
    const next = i === sel ? null : i;
    motionOf.lift.forEach((s, k) => (s.to = k === next ? 1 : 0));
    if (next !== null) setTop(next);
    setSel(next);
    kick();
  };
  const point = (i: number | null) => {
    motionOf.hover.forEach((s, k) => (s.to = k === i ? 1 : 0));
    kick();
  };

  const turn = Math.min(1, Math.max(0, motionOf.share[0]!.x)) * 360;
  const spans = [
    [0, turn],
    [turn, 360],
  ] as const;
  const slices = spans.map(([s0, s1], i) => {
    const m = rad((s0 + s1) / 2);
    const L = motionOf.lift[i]!.x;
    const d = motionOf.drop[i]!.x;
    const up = motionOf.hover[i]!.x * (1 - Math.min(1, Math.max(0, L)));
    const pts = outline(s0, s1, BIG * HOLE, BIG, ROUND);
    const ox = CX + Math.cos(m) * L * LIFT_OUT;
    const oy = TABLE + Math.sin(m) * L * LIFT_OUT * TILT - (L * LIFT_UP * (1 - Math.max(0, Math.sin(m))) + up * 3 + d * DROP);
    const put = (z: number) => ([x, y]: Pt): Pt => [ox + x, oy + y * TILT - z];
    return {
      top: `M ${line(pts.map(put(DEPTH)))} Z`,
      walls: facing(pts).map((run) => ({ d: `M ${line(run.map(put(DEPTH + 0.5)))} L ${line([...run].reverse().map(put(0)))} Z`, y: run.reduce((sum, p) => sum + p[1], 0) / run.length })),
      opacity: Math.min(1, Math.max(0, 1 - d) ** 2),
      drawn: s1 - s0 >= LEAST,
    };
  });
  const last = top !== null && slices[top]!.drawn && motionOf.lift[top]!.x > 0.08 ? top : null;
  const rest = slices.map((s, i) => ({ s, i })).filter(({ s, i }) => s.drawn && i !== last);
  const walls = rest.flatMap(({ s, i }) => s.walls.map((w, k) => ({ ...w, i, k }))).sort((a, b) => a.y - b.y);
  // the ring listens as one: each path only says which part it is
  const partAt = (e: SyntheticEvent) => {
    const n = (e.target as Element).getAttribute("data-part");
    return n === null ? null : Number(n);
  };
  const props = (i: number) => ({ "data-part": i, "data-paid": i === 0 || undefined });
  const paint = (i: number, side: "top" | "wall") => ({ opacity: slices[i]!.opacity, ...(i === 0 && { fill: `url(#${id}-${side})` }) });
  const shown = sel === null ? { name: "In all", paise: paidPaise + leftPaise } : parts[sel]!;
  const lifted = last === null ? null : slices[last]!;

  return (
    <div className="bdg" ref={root}>
      <div className="bdg-plot" onPointerOver={(e) => point(partAt(e))} onPointerLeave={() => point(null)} onClick={(e) => pick(partAt(e))}>
        <svg viewBox={`0 0 ${PLOT} ${H}`} aria-hidden>
          <linearGradient id={`${id}-top`}>
            <stop stopColor="#8ff0c8" />
            <stop offset="1" stopColor="#c6f59b" />
          </linearGradient>
          <linearGradient id={`${id}-wall`}>
            <stop stopColor="#4fb08a" />
            <stop offset="1" stopColor="#86c06a" />
          </linearGradient>
          {walls.map(({ i, k, d }) => (
            <path key={`w${i}${k}`} className="bdg-wall" d={d} {...props(i)} style={paint(i, "wall")} />
          ))}
          {rest.map(({ s, i }) => (
            <path key={`t${i}`} className="bdg-top" d={s.top} {...props(i)} style={paint(i, "top")} />
          ))}
          {last !== null && lifted && (
            <g>
              {lifted.walls.map((w, k) => (
                <path key={k} className="bdg-wall" d={w.d} {...props(last)} style={paint(last, "wall")} />
              ))}
              <path className="bdg-top" d={lifted.top} {...props(last)} style={paint(last, "top")} />
            </g>
          )}
        </svg>
        <span className="bdg-fig" role="img" aria-label={`${shown.name} ${formatRupees(shown.paise)}`}>
          <Figure v={formatRupees(shown.paise)} />
        </span>
      </div>
      <div className="bdg-keys">
        {parts.map((p, i) => (
          <button key={p.name} type="button" aria-pressed={sel === i} className="bdg-key" onClick={() => pick(i)} onPointerEnter={() => point(i)} onPointerLeave={() => point(null)}>
            <span className="bdg-dot" data-paid={i === 0 || undefined} />
            <span>{p.name}</span>
            <span className="bdg-sum">{formatRupees(p.paise)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
