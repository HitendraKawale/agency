"use client";

import { useRef, type PointerEvent } from "react";

// A signature is SVG path data of moves and lines in a 358 by 148 box, the size of the pad on a phone (C9). That is
// all lib/proposals/write.ts accepts, so what is stored can always be drawn again.
const W = 358;
const H = 148;
/** below the server's limit, so a long scribble stops growing and is never refused */
const MAX_LENGTH = 39_000;

export function Signature({ path, label }: { path: string; label: string }) {
  return (
    <svg className="pf-sign-ink" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path d={path} />
    </svg>
  );
}

/** Draw with a finger, a pen or the mouse. `path` is what has been drawn so far, "" for nothing. */
export function SignaturePad({ path, onDraw }: { path: string; onDraw: (path: string) => void }) {
  const drawn = useRef(path);
  const last = useRef<[number, number] | null>(null);

  const at = (e: { clientX: number; clientY: number }, box: DOMRect): [number, number] => {
    const place = (v: number, size: number, max: number) => Math.round(Math.min(max, Math.max(0, (v / size) * max)) * 10) / 10;
    return [place(e.clientX - box.left, box.width, W), place(e.clientY - box.top, box.height, H)];
  };
  const add = (text: string) => {
    if (drawn.current.length + text.length > MAX_LENGTH) return;
    drawn.current += text;
    onDraw(drawn.current);
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // cleared since the last stroke
    if (path === "") drawn.current = "";
    const [x, y] = at(e, e.currentTarget.getBoundingClientRect());
    last.current = [x, y];
    // the short line makes a tap a dot
    add(`${drawn.current ? " " : ""}M${x} ${y} L${Math.min(W, x + 0.1)} ${y}`);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!last.current || !e.isPrimary) return;
    const box = e.currentTarget.getBoundingClientRect();
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    let text = "";
    for (const point of events.length ? events : [e.nativeEvent]) {
      const [x, y] = at(point, box);
      const [px, py] = last.current;
      if (Math.hypot(x - px, y - py) < 1) continue;
      last.current = [x, y];
      text += ` L${x} ${y}`;
    }
    if (text) add(text);
  };
  const up = () => {
    last.current = null;
  };

  return (
    <svg className="pf-sign-ink pf-sign-pad" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={path ? "Your signature" : "Draw your signature here"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <path d={path} />
    </svg>
  );
}
