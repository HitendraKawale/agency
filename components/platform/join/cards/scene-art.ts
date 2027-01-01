// What the scene cards share (Rain, Sign, Bunker): each runs one of our lab scenes on a canvas of its own, which every frame the
// badge sees is copied into the card's picture, and each prints the name in white over it, at the top or at the foot.
import { nameLines } from "./words";
import type { Words } from "./front";
import type { Art, Kit } from "./gl";

/** A scene as a card runs it. `follow` is told how alive the name is each frame (0 to 1) and answers in its own way. */
export type Live = {
  canvas: HTMLCanvasElement;
  render: (delta: number, still: boolean) => void;
  follow: (fill: number, still: boolean) => void;
  point?: (at: { x: number; y: number } | null) => void;
  /** which way is down on the card, as the badge feels it (Moment.down) */
  feel?: (down: { x: number; y: number }) => void;
  begin?: () => void;
  dispose: () => void;
};

// the scene's canvas has its top row first; the card's picture has its foot at uv.y 0
const SHOW = `#version 300 es
precision highp float; uniform sampler2D tex; in vec2 uv; out vec4 o;
void main(){ o = vec4(texture(tex, vec2(uv.x, 1. - uv.y)).rgb, 1.); }`;

/** A card's picture made of a scene. `load` fetches the scene's code and assets, so neither is downloaded until a card needs it. */
export async function sceneArt(k: Kit, size: { width: number; height: number }, load: (width: number, height: number) => Promise<Live>): Promise<Art | null> {
  const { gl } = k;
  const [show, live] = await Promise.all([k.program(SHOW), load(size.width, size.height).catch(() => null)]);
  if (!show || !live) {
    live?.dispose();
    return null;
  }
  const tex = k.run(() => k.texture());
  let seen = -1;
  return {
    draw: ({ fill, time, still, down }) => {
      live.follow(fill, still);
      if (down) live.feel?.(down);
      const delta = seen < 0 ? 0 : Math.min(Math.max(time - seen, 0), 0.1);
      seen = time;
      live.render(delta, still);
      gl.useProgram(show.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, live.canvas);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !still;
    },
    begin: () => live.begin?.(),
    point: live.point,
    dispose: () => {
      live.dispose();
      k.dispose();
    },
  };
}

const W = 300;
const EDGE = 18;

/** The name large and white on the left, the role under it in grey: from the top for `top`, ending at the foot for `foot`. */
export const sceneWords = (at: "top" | "foot") => (ctx: CanvasRenderingContext2D, d: Words, font: string) => {
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const lines = nameLines(d.name.trim() || d.unnamed);
  const set = (size: number) => {
    ctx.font = `600 ${size}px ${font}`;
    ctx.letterSpacing = `${-size * 0.045}px`;
  };
  set(100);
  const longest = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
  const size = Math.min(40, ((W - EDGE * 2) / longest) * 100);
  set(size);
  const step = size * 0.94;
  // the first line's baseline, and the role's
  const first = at === "top" ? EDGE + size * 0.8 : 380 - (lines.length - 1) * step;
  const role = at === "top" ? first + (lines.length - 1) * step + 22 : 404;
  ctx.fillStyle = "#fff";
  ctx.globalAlpha = d.name.trim() ? 1 : 0.3;
  lines.forEach((l, i) => ctx.fillText(l, EDGE - size * 0.02, first + i * step));
  ctx.globalAlpha = 1;
  ctx.font = `500 13px ${font}`;
  ctx.letterSpacing = "-0.1px";
  ctx.fillStyle = "#a3a3a3";
  ctx.fillText([d.title.trim(), d.city.trim()].filter(Boolean).join(", "), EDGE, role);
};
