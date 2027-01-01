// How the icon editor places a picture in its square (components/platform/icon-picker.tsx). Pure, and the same at every size
// it is drawn: `zoom` 1 shows the whole picture, and `x` and `y` are how far its middle is from the square's, in squares.
export type Placed = { zoom: number; x: number; y: number };

const scaleOf = (w: number, h: number) => 1 / Math.max(w, h);

/** Where a `w` by `h` picture is drawn in a square of `px`. */
export function place(w: number, h: number, px: number, { zoom, x, y }: Placed): { x: number; y: number; w: number; h: number } {
  const s = scaleOf(w, h) * zoom * px;
  return { w: w * s, h: h * s, x: px / 2 + x * px - (w * s) / 2, y: px / 2 + y * px - (h * s) / 2 };
}

/** The same place kept within reason: the picture can't be dragged out of the square, or made too small to find. */
export function fits(at: Placed, { w, h }: { w: number; h: number }): Placed {
  const zoom = Math.min(4, Math.max(0.5, at.zoom));
  const reach = (side: number) => Math.max(0.25, Math.abs(side * scaleOf(w, h) * zoom - 1) / 2);
  const held = (v: number, side: number) => Math.min(reach(side), Math.max(-reach(side), v));
  return { zoom, x: held(at.x, w), y: held(at.y, h) };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
/** Black or white, whichever reads on `hex`. */
export function inkOn(hex: string): "#000000" | "#ffffff" {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? "#000000" : "#ffffff";
}

/** "LC" for Lumen Clinics, "B" for Bruh. */
export function lettersOf(name: string): string {
  const words = name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join("");
}

/** The colour there is most of in a picture's RGBA, or null when it is all clear. Greys count only when there is nothing else. */
export function ownColour(data: ArrayLike<number>): string | null {
  const seen = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
    if (a < 200) continue;
    const key = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
    const s = seen.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    const weight = Math.max(r, g, b) - Math.min(r, g, b) > 24 ? 4 : 1;
    seen.set(key, { n: s.n + weight, r: s.r + r * weight, g: s.g + g * weight, b: s.b + b * weight });
  }
  const top = [...seen.values()].sort((a, b) => b.n - a.n)[0];
  return top ? `#${[top.r, top.g, top.b].map((c) => Math.round(c / top.n).toString(16).padStart(2, "0")).join("")}` : null;
}
