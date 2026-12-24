"use client";

import { useEffect, useRef } from "react";
import { burnt, PASS, type PassStyle } from "@/lib/crew/pass";
import { cn } from "@/lib/utils";
import { drawStill, readyFront } from "./cards/front";

export type PassDetails = {
  name: string;
  title?: string | null;
  city?: string | null;
  style: PassStyle;
  /** what stands where the name will go */
  unnamed?: string;
  /** false while the name is still being typed, when the card is only as alive as the name is long */
  whole?: boolean;
};

export const lifeOf = ({ name, whole = true }: PassDetails) => (whole && name.trim() ? 1 : burnt(name));

/** A crew card, flat and at rest: Settings, the picker, and /join where there is no 3D badge. */
export function PassFace({ className, name, title, city, style, unnamed = "Your name", whole }: PassDetails & { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fill = lifeOf({ name, style, whole });
  useEffect(() => {
    let gone = false;
    void readyFront(style, false).then(() => {
      if (!gone && canvas.current) drawStill(canvas.current, { style, name, title: title ?? "", city: city ?? "", unnamed, fill });
    });
    return () => {
      gone = true;
    };
  }, [style, name, title, city, unnamed, fill]);
  return (
    <canvas
      ref={canvas}
      width={PASS.width * 2}
      height={PASS.height * 2}
      role="img"
      aria-label={name.trim() ? `Crew card for ${name.trim()}` : "Crew card, still blank"}
      className={cn("block h-auto w-full rounded-[6%/4.25%]", className)}
      style={{ background: PASS.ground }}
    />
  );
}
