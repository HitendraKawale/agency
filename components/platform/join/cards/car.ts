// The Car card: the site's heat car, seen from above, dropping out of a column of heat that starts at the lanyard.
// The picture is not a flat photo. car.webp holds the car as clay (left half: its shading, right half: its silhouette) at
// the card's own 1200x1696, and the site's heat shader (public/f1/heatcar.html) colours it here, so it is never scaled up
// and the heat can arrive with the name. Without WebGL2 there are two stills, car-dark.webp and car-hot.webp.
//
// Car: "Aston Martin F1 AMR23 2023" by Redgrund, CC BY 4.0, the model already used and credited in public/f1.
import { PASS } from "@/lib/crew/pass";
import type { Words } from "./front";
import { bitmap, pause, RAMP, type Art, type Kit } from "./gl";

const W = PASS.width;

/* ---- the words: centred under the nose, on the line the lanyard and the car already make ---- */

const EDGE = 18;
const LAST = 380; // baseline of the name's last line; a large name sits higher, so a y or g clears the line below

/** One line for one word; otherwise the two lines that come out most even, so neither is longer than it must be. */
export function nameLines(name: string): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  let best = [words.join(" ")];
  let least = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...pair.map((l) => l.length));
    if (longest < least) [best, least] = [pair, longest];
  }
  return best;
}

export function carWords(ctx: CanvasRenderingContext2D, d: Words, font: string) {
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  const lines = nameLines(d.name.trim() || d.unnamed);
  ctx.globalAlpha = d.name.trim() ? 1 : 0.3;
  if (lines[0]) {
    const set = (size: number) => {
      ctx.font = `600 ${size}px ${font}`;
      ctx.letterSpacing = `${-size * 0.045}px`;
    };
    set(100);
    const longest = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
    const size = Math.min(lines.length > 1 ? 44 : 66, ((W - EDGE * 2) / longest) * 100);
    set(size);
    const last = Math.min(LAST, 387.5 - size * 0.21);
    // tracking is also added after the last letter, so half of it is given back
    lines.forEach((l, i) => ctx.fillText(l, W / 2 - size * 0.0225, last - (lines.length - 1 - i) * size * 0.94));
  }
  ctx.globalAlpha = 1;
  ctx.font = `500 15.5px ${font}`;
  ctx.letterSpacing = "-0.25px";
  ctx.fillStyle = "#a6a6a6";
  ctx.fillText([d.title.trim(), d.city.trim()].filter(Boolean).join(", "), W / 2, 404);
}

/* ---- the picture ---- */

const UNPACK = `#version 300 es
precision highp float; uniform sampler2D tex; uniform float times; in vec2 uv; out vec4 o;
void main(){ vec2 q = vec2(uv.x * .5, 1. - uv.y); float a = texture(tex, q + vec2(.5, 0.)).r; o = vec4(texture(tex, q).r * mix(1., a, times), 0., 0., a); }`;

const HEAT = `#version 300 es
precision highp float;
uniform sampler2D L0, L1, L2, L3, L4, L5; uniform float fill, t; in vec2 uv; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .65 * vn(p) + .35 * vn(p * 2.03 + 7.1); }
${RAMP}
// L0 holds plain shading, the blurs hold it times the silhouette. Returns it times the silhouette
vec4 level(float s, vec2 q){
  if (s < 1.) { vec4 c = texture(L0, q); c.r *= c.a; return mix(c, texture(L1, q), max(s, 0.)); }
  if (s < 2.) return mix(texture(L1, q), texture(L2, q), s - 1.);
  if (s < 3.) return mix(texture(L2, q), texture(L3, q), s - 2.);
  return mix(texture(L3, q), texture(L4, q), s - 3.); }
void main(){
  float y = 1. - uv.y;                                  // 0 at the lanyard, 1 at the foot
  float drift = fbm(vec2(uv.x * 3., y * 2. - t * .25)) - .5;
  float front = mix(-.12, .92, fill) + .05 * drift;     // how far down the heat has come
  float hot = smoothstep(front + .05, front - .07, y) * smoothstep(.06, .2, y); // it starts below the clip
  // what the heat has just passed is molten; it sets again from the nose up, and the top never does
  float melt = max(smoothstep(.33, .33 - .2, y), hot * smoothstep(front - .34, front - .02, y) * smoothstep(1., .8, fill)) * hot;
  vec2 q = uv + vec2(fbm(vec2(uv.x * 4., y * 3. - t * .3)) - .5, 0.) * .03 * melt;
  vec4 c = level(melt * 4., q);
  float shade = melt > 0. ? c.r / max(c.a, 1e-3) : texture(L0, q).r;
  float v = .1 + t / 14. + -.68 * y + .28 * texture(L5, q).a + .8 * mix(1., c.a, min(1., melt * 4.)) + -.5 * (shade - .5) * (1. - .6 * melt);
  vec3 cold = vec3(.012 + .2 * pow(shade, 2.6));
  vec3 lit = ramp(v);
  vec3 col = mix(cold, lit, hot);
  o = vec4(mix(vec3(.0275), col, mix(c.a, smoothstep(0., .72, c.a), min(1., melt * 4.))), 1.);
}`;

/** The blurs are made once, a step at a time; after that a frame is a single pass. */
export async function carArt(k: Kit, car: string): Promise<Art | null> {
  const { gl, run } = k;
  const [unpack, heat, blur, picture] = await Promise.all([k.program(UNPACK), k.program(HEAT), k.blurrer(), bitmap(car)]);
  if (!unpack || !heat || !blur) return null;
  const sheet = run(() => {
    gl.activeTexture(gl.TEXTURE0);
    const t = k.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    picture.close();
    return t;
  });
  await pause();
  const levels = run(() => {
    const [sharp, solid] = [k.target(1200, 1696), k.target(1200, 1696)];
    gl.useProgram(unpack.p);
    gl.uniform1f(unpack.at("times"), 0);
    k.pass(sharp, sheet);
    gl.uniform1f(unpack.at("times"), 1);
    k.pass(solid, sheet);
    let last = solid;
    const made = [sharp.t];
    // each level is half the last, and drawn out downwards, so the car melts along its length
    for (const [i, tall] of [1, 1.5, 2, 2.5, 1.5].entries()) {
      last = blur(last.t, 600 >> (i + 1), 848 >> (i + 1), tall);
      made.push(last.t);
    }
    gl.useProgram(heat.p);
    made.forEach((_, i) => gl.uniform1i(heat.at(`L${i}`), i));
    return made;
  });
  const [uFill, uTime] = [heat.at("fill"), heat.at("t")];
  return {
    draw: ({ fill, time, still }) => {
      gl.useProgram(heat.p);
      k.bind(levels);
      gl.uniform1f(uFill, fill);
      gl.uniform1f(uTime, still ? 0 : time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return fill > 0;
    },
    dispose: k.dispose,
  };
}
