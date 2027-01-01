"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import type { Commit } from "@/lib/platform/project";
import { cn } from "@/lib/utils";

/** how far the ticks beside the pointer reach out, by how many days away they are */
const NEAR = [14, 9, 4];

/**
 * Every day of the project down the side, newest at the top, as long as what happened on it. The days you are reading are
 * lit. Move over it to read a day, press or drag to go there. The list says all of it in words, so this is for the pointer.
 */
export function DayRail({ history, todayIso, liveIso, box }: { history: readonly Commit[]; todayIso: string; liveIso: string | null; box: RefObject<HTMLElement | null> }) {
  const rail = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<number | null>(null);
  const [seen, setSeen] = useState<[string, string] | null>(null);
  const first = history.at(-1)?.whenIso ?? todayIso;
  const last = liveIso && liveIso > todayIso ? liveIso : todayIso;
  const n = daysBetween(first, last) + 1;
  const isoAt = (i: number) => addDays(last, -i);

  useEffect(() => {
    const list = box.current;
    const page = list?.closest<HTMLElement>("[data-after]");
    if (!list || !page) return;
    let frame = 0;
    const look = () => {
      frame = 0;
      const view = page.getBoundingClientRect();
      const on = [...list.querySelectorAll<HTMLElement>("[data-day]")].filter((r) => {
        const b = r.getBoundingClientRect();
        return b.bottom > view.top + 40 && b.top < view.bottom - 40;
      });
      const [a, z] = [on[0]?.dataset.day, on.at(-1)?.dataset.day];
      setSeen((was) => (a && z ? (was?.[0] === a && was[1] === z ? was : [a, z]) : null));
    };
    const soon = () => void (frame ||= requestAnimationFrame(look));
    soon();
    page.addEventListener("scroll", soon, { passive: true });
    const watch = new ResizeObserver(soon);
    watch.observe(list);
    return () => {
      cancelAnimationFrame(frame);
      page.removeEventListener("scroll", soon);
      watch.disconnect();
    };
  }, [box, history]);

  // too short to need a map of it
  if (n < 14) return null;
  const count = new Map<string, number>();
  for (const c of history) count.set(c.whenIso, (count.get(c.whenIso) ?? 0) + 1);
  const point = (e: PointerEvent) => {
    const b = rail.current!.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((e.clientY - b.top) / b.height) * n)));
  };
  const go = (i: number, smooth: boolean) => {
    const iso = isoAt(i);
    const rows = [...(box.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])];
    (rows.find((r) => r.dataset.day! <= iso) ?? rows.at(-1))?.scrollIntoView({ block: "center", behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  };
  const iso = over === null ? null : isoAt(over);
  const what = history.filter((c) => c.whenIso === iso);
  return (
    <div
      ref={rail}
      aria-hidden
      className="sticky top-4 flex h-[min(620px,calc(100dvh-120px))] w-16 cursor-pointer touch-none select-none flex-col max-xl:hidden"
      onPointerMove={(e) => {
        const i = point(e);
        setOver(i);
        if (e.buttons & 1) go(i, false);
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        go(point(e), true);
      }}
      onPointerLeave={() => setOver(null)}
    >
      {Array.from({ length: n }, (_, i) => {
        const day = isoAt(i);
        const some = count.get(day) ?? 0;
        const reading = seen && day <= seen[0] && day >= seen[1];
        const near = over === null ? 0 : (NEAR[Math.abs(i - over)] ?? 0);
        return (
          <span key={day} className="flex min-h-0 flex-1 items-center justify-end">
            <span
              className={cn("h-[2px] rounded-full transition-[width,background-color] duration-150", day === liveIso ? "heat-day h-[3px]" : i === over ? "bg-ink" : day === todayIso ? "bg-ink" : reading ? (some ? "bg-ink-1" : "bg-ink-3") : some ? "bg-ink-3" : "bg-[#2b2b2b]")}
              style={{ width: (day === liveIso || day === todayIso ? 22 : some ? 10 + Math.min(4, some) * 5 : 6) + near }}
            />
          </span>
        );
      })}
      {iso && (
        <span className="pointer-events-none absolute right-[calc(100%+4px)] w-max max-w-[220px] -translate-y-1/2 rounded-lg bg-raised-hover px-2.5 py-1.5 text-[12px] leading-4 text-ink" style={{ top: `${((over! + 0.5) / n) * 100}%` }}>
          <span className="font-medium">{shortDate(iso)}</span>
          <span className="block truncate text-faint">{iso === liveIso ? "Goes live" : what.length ? `${what[0]!.text}${what.length > 1 ? `, and ${what.length - 1} more` : ""}` : iso > todayIso ? "Still ahead" : "Quiet"}</span>
        </span>
      )}
    </div>
  );
}
