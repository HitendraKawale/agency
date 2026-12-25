import { useEffect, useRef, useState } from "react";
import { useStill } from "@/components/ui/use-still";
import { startBadge, type Badge, type BadgeFace } from "./badge";

/** Runs the 3D badge (badge.ts) on `canvas`, hanging in `slot`. `flat` when it can't: no WebGL, or motion turned down. */
export function useBadge(face: BadgeFace) {
  const still = useStill();
  const canvas = useRef<HTMLCanvasElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const badge = useRef<Badge | null>(null);
  const latest = useRef(face);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    latest.current = face;
    badge.current?.show(face);
  }, [face]);
  useEffect(() => {
    if (still || !canvas.current || !slot.current) return;
    let gone = false;
    void startBadge(canvas.current, slot.current, latest.current.style)
      .catch(() => null)
      .then((b) => {
        if (gone) return b?.destroy();
        badge.current = b;
        if (b) b.show(latest.current);
        else setFlat(true);
      });
    return () => {
      gone = true;
      badge.current?.destroy();
      badge.current = null;
    };
  }, [still]);
  return { canvas, slot, badge, flat: flat || still };
}
