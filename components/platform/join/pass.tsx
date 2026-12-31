"use client";

import { useEffect, useRef } from "react";
import { burnt, PASS, type PassStyle } from "@/lib/crew/pass";
import { cn } from "@/lib/utils";
import { drawStill } from "./cards/front";

export type PassDetails = {
  name: string;
  title?: string | null;
  city?: string | null;
  style: PassStyle;
  /** what stands where the name will go */
  unnamed?: string;
  /** false while the name is still being typed, when the card is only as alive as the name is long */
  whole?: boolean;
  /** how alive the card is, 0 to 1, where the name isn't what says so */
  life?: number;
};

export const lifeOf = ({ name, whole = true, life }: PassDetails) => life ?? (whole && name.trim() ? 1 : burnt(name));

/**
 * The finished card at rest as a 288 by 408 PNG with its corners rounded, the way the emails a crew member sends sign with it
 * (lib/crew/card.ts keeps it). Null where the browser can't draw it.
 */
export async function passPng({ name, title, city, style }: Pick<PassDetails, "name" | "title" | "city" | "style">): Promise<Blob | null> {
  const w = 288;
  const h = 408;
  const still = Object.assign(document.createElement("canvas"), { width: w, height: h });
  await drawStill(still, { style, name, title: title ?? "", city: city ?? "", unnamed: "", fill: 1 }, () => false);
  const out = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = out.getContext("2d");
  if (!c) return null;
  c.beginPath();
  // the same corners as PassFace's, 6% of the width and 4.25% of the height
  c.roundRect(0, 0, w, h, [w * 0.06]);
  c.clip();
  c.drawImage(still, 0, 0);
  return new Promise((resolve) => out.toBlob(resolve, "image/png"));
}

/** A card, flat and at rest: Settings, the picker, /join where there is no 3D badge, and a client's or referrer's in /c. */
export function PassFace({ className, name, title, city, style, unnamed = "Your name", whole, life, label }: PassDetails & { className?: string; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fill = lifeOf({ name, style, whole, life });
  useEffect(() => {
    let gone = false;
    if (canvas.current) void drawStill(canvas.current, { style, name, title: title ?? "", city: city ?? "", unnamed, fill }, () => gone);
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
      aria-label={label ?? (name.trim() ? `Crew card for ${name.trim()}` : "Crew card, still blank")}
      className={cn("block h-auto w-full rounded-[6%/4.25%]", className)}
      style={{ background: PASS.ground }}
    />
  );
}
