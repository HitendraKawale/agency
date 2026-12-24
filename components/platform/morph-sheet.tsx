"use client";

// The phone's peek and its list of pages. The row or button you press grows into the panel, and the panel goes
// back into it: the same surface, never a drawer from the edge. Drag it down and it follows the finger one to one,
// shrinking a little as the page behind comes forward; let go and it carries on at the finger's speed, back into
// place or back into the row. The pattern is trove/cn's list-detail morph and Apple's fluid interfaces.
//
// It grows by clip, not by scale, so nothing inside it stretches: `p` runs 0 (the row) to 1 (the panel) and `y` is
// the finger. Both are springs that start from where they are, so opening can be caught halfway.
import { Dialog } from "@base-ui/react/dialog";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { sheet } from "@/lib/platform/motion";

type Box = { top: number; left: number; width: number; height: number };
type Drag = { id: number; x: number; y: number; engaged: boolean; samples: { t: number; y: number }[] };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Its box with the page at full size, though the page behind an open sheet is drawn smaller. */
function boxOf(el: Element | null, page: HTMLElement | null): Box | null {
  if (!el?.isConnected) return null;
  const was = page?.style.transform ?? "";
  if (page) page.style.transform = "none";
  const r = el.getBoundingClientRect();
  if (page) page.style.transform = was;
  return r.width ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
}

export function MorphSheet({
  open,
  onClose,
  origin,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** what it grows out of, asked again when it closes: the row may have moved */
  origin: () => Element | null;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  const p = useMotionValue(0);
  const y = useMotionValue(0);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const popup = useRef<HTMLDivElement | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const from = useRef<Box>({ top: 0, left: 0, width: 0, height: 0 });
  const to = useRef<Box>({ top: 0, left: 0, width: 0, height: 0 });
  const throwSpeed = useRef(0);
  const drag = useRef<Drag | null>(null);

  const page = () => document.querySelector<HTMLElement>(".pf-main");

  const measure = useCallback(() => {
    const el = popup.current;
    if (!el) return;
    // offsets ignore the transform it is wearing
    to.current = { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight };
    const o = origin();
    from.current = boxOf(o, page()) ?? { ...to.current, top: window.innerHeight };
    // a still copy of the row rides on top while the panel takes over from it
    const g = ghost.current;
    if (!g) return;
    g.replaceChildren();
    if (!o) return;
    const copy = o.cloneNode(true) as HTMLElement;
    for (const n of [copy, ...copy.querySelectorAll("*")]) for (const a of ["id", "data-row-id"]) n.removeAttribute(a);
    g.append(copy);
    Object.assign(g.style, { left: `${from.current.left - to.current.left}px`, width: `${from.current.width}px`, height: `${from.current.height}px` });
  }, [origin]);

  useEffect(() => {
    if (!mounted) return;
    let frame = 0;
    if (open) {
      // the portal's panel is in the page a frame after `mounted`
      frame = requestAnimationFrame(() => {
        measure();
        animate(p, 1, reduce ? { duration: 0.12 } : sheet.open);
      });
      return () => cancelAnimationFrame(frame);
    }
    measure();
    const speed = throwSpeed.current;
    throwSpeed.current = 0;
    animate(y, 0, { ...sheet.close, velocity: speed });
    const done = animate(p, 0, reduce ? { duration: 0.12 } : sheet.close);
    let live = true;
    void done.then(() => live && setMounted(false));
    return () => {
      live = false;
    };
  }, [open, mounted, measure, reduce, p, y]);

  // the page behind steps back as the panel comes up, and forward again under the finger
  useEffect(() => {
    if (!mounted || reduce) return;
    const el = page();
    if (!el) return;
    const button = document.querySelector<HTMLElement>(".pf-menu-btn");
    const draw = () => {
      const q = clamp01(p.get()) * (1 - clamp01(y.get() / (to.current.height || 1)));
      el.style.transform = q ? `scale(${1 - sheet.recede * q})` : "";
      el.style.borderRadius = q ? `${sheet.radius * q}px` : "";
      // the phone's menu button floats over the page, so it steps out of the way instead
      if (button) button.style.opacity = q ? String(1 - q) : "";
    };
    const stops = [p.on("change", draw), y.on("change", draw)];
    return () => {
      for (const stop of stops) stop();
      el.style.transform = "";
      el.style.borderRadius = "";
      if (button) button.style.opacity = "";
    };
  }, [mounted, reduce, p, y]);

  const clipPath = useTransform(p, (v) => {
    if (reduce) return "none";
    const t = Math.max(0, v);
    if (t >= 0.9995) return `inset(0px round ${sheet.radius}px)`;
    const [a, b] = [from.current, to.current];
    const left = mix(a.left, b.left, t) - b.left;
    const right = b.left + b.width - mix(a.left + a.width, b.left + b.width, t);
    const bottom = b.height - mix(a.height, b.height, t);
    return `inset(0px ${Math.max(0, right)}px ${Math.max(0, bottom)}px ${Math.max(0, left)}px round ${mix(sheet.rowRadius, sheet.radius, t)}px)`;
  });
  const top = useTransform([p, y], ([v = 0, d = 0]: number[]) => (reduce ? d : mix(from.current.top, to.current.top, v) - to.current.top + d));
  const scale = useTransform(y, (d) => (reduce || d <= 0 ? 1 : 1 - (sheet.shrink * d) / (d + 260)));
  const scrim = useTransform([p, y], ([v = 0, d = 0]: number[]) => clamp01(v) * (1 - clamp01(d / (to.current.height || 1)) * 0.7));
  const body = useTransform(p, reduce ? [0, 1] : [0.12, 0.55], [0, 1]);
  const row = useTransform(p, [0, 0.35], [1, 0]);
  const whole = useTransform(p, [0, 1], [reduce ? 0 : 1, 1]);

  /* ---- the finger ---- */
  const down = (e: PointerEvent) => {
    if (!open || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select")) return;
    // inside something scrolled, a downward pull is a scroll; the grab bar always moves the panel
    if (!el.closest("[data-sheet-grab]")) {
      for (let n: HTMLElement | null = el; n && n !== e.currentTarget; n = n.parentElement) if (n.scrollTop > 0) return;
      if ((e.currentTarget as HTMLElement).scrollTop > 0) return;
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, engaged: false, samples: [] };
  };
  const moved = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (!d.engaged) {
      const dx = Math.abs(e.clientX - d.x);
      if (Math.max(dx, Math.abs(dy)) < sheet.slop) return;
      if (dx > Math.abs(dy)) {
        drag.current = null;
        return;
      }
      d.engaged = true;
      d.y = e.clientY - y.get(); // it doesn't jump by the slop, or by where a spring had left it
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const pull = e.clientY - d.y;
    y.stop();
    // there is nothing above it: pulled up, it resists
    y.set(pull >= 0 ? pull : reduce ? 0 : (-sheet.lift * -pull) / (-pull + 90));
    d.samples = [...d.samples.filter((s) => e.timeStamp - s.t < 80), { t: e.timeStamp, y: e.clientY }];
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.engaged) return;
    // the press that ended a drag is not a tap on whatever was under it
    const eat = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);

    const a = d.samples[0];
    const z = d.samples.at(-1);
    const speed = a && z && z.t > a.t && e.timeStamp - z.t < 100 ? ((z.y - a.y) / (z.t - a.t)) * 1000 : 0;
    if (e.type !== "pointercancel" && (speed > sheet.flick || (y.get() > sheet.travel && speed > -100))) {
      throwSpeed.current = speed;
      onClose();
    } else animate(y, 0, { ...sheet.settle, velocity: speed });
  };
  // a touch only becomes ours if its first move is claimed before the browser starts to scroll
  const attach = useCallback(
    (el: HTMLDivElement | null) => {
      popup.current = el;
      if (!el) return;
      const hold = (e: TouchEvent) => {
        const d = drag.current;
        const t = e.touches[0];
        if (d && t && (d.engaged || (t.clientY > d.y && t.clientY - d.y >= Math.abs(t.clientX - d.x)))) e.preventDefault();
      };
      el.addEventListener("touchmove", hold, { passive: false });
      return () => {
        el.removeEventListener("touchmove", hold);
        popup.current = null;
      };
    },
    [],
  );

  return (
    <Dialog.Root open={mounted} modal="trap-focus" onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <div {...pfPortal}>
          <Dialog.Backdrop className="pf-morph-scrim" data-closing={open ? undefined : ""} render={<motion.div style={{ opacity: scrim }} />} />
          <Dialog.Popup
            ref={attach}
            className={`pf-morph-sheet ${className ?? ""}`}
            aria-label={label}
            data-pf-modal
            initialFocus={popup}
            data-closing={open ? undefined : ""}
            onPointerDown={down}
            onPointerMove={moved}
            onPointerUp={up}
            onPointerCancel={up}
            render={<motion.div style={{ clipPath, y: top, scale, opacity: whole }} />}
          >
            <motion.div ref={ghost} className="pf-morph-row" style={{ opacity: row }} aria-hidden inert />
            <motion.div className="pf-morph-body" style={{ opacity: body }}>
              <div className="pf-morph-grab" data-sheet-grab />
              {children}
            </motion.div>
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
