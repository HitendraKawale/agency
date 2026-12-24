// The Heat card: the person's own initial, as heavy as our wordmark, melting through the footer's heat.
//
// The shader is lib/mark/heat-logo.ts: same noise, same drag, same spectrum, same blur radii (in units of a 240 high
// letter). What differs: the mask is one glyph instead of the wordmark, the blobs hang on that glyph's own right-hand
// contour and never leave, and two masks can be mixed, so a changed initial melts into the next one.
//
// One WebGL context serves every card on the page. It draws off screen and is copied into the caller's 2D canvas, so a
// grid of cards costs no contexts of its own.
import { wordmark } from "@/lib/mark/wordmark";

export type HeatFace = {
  name: string;
  title?: string | null;
  city?: string | null;
  /** stands dimly where the name will go */
  unnamed: string;
  /** how much of the heat the name has earned, 0 to 1 */
  fill: number;
  /** seconds; any steadily rising clock */
  time: number;
};
export type HeatOptions = {
  /** the CSS family Geist is loaded under; the 900 and 600 weights must be loaded before the first call */
  family?: string;
  /** a still: no morph between letters, and never asks for another frame. For grids and reduced motion */
  still?: boolean;
  /** samples per pixel each way, 1 or 2; 2 for stills and below 900 px wide unless given */
  samples?: 1 | 2;
};

const [W, H] = [300, 424];
const GROUND = "#070707";
const FONT = "Geist";

/* ---- the words: the top of the card, clear of the slot ---- */

const LEFT = 18;
const ROOM = W - 2 * LEFT;
const WORDS = { top: 46, foot: 142 } as const;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const setType = (c: Ctx, family: string, weight: number, size: number, tracking: number) => {
  c.font = `${weight} ${size}px ${family}, "Geist", system-ui, sans-serif`;
  c.letterSpacing = `${size * tracking}px`;
};

function words(c: Ctx, f: HeatFace, family: string) {
  const [first = "", ...rest] = (f.name.trim() || f.unnamed).split(/\s+/);
  const lines = rest.length ? [first, rest.join(" ")] : first ? [first] : [];
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  let foot: number = WORDS.top + 76 * 0.71; // with no name yet, the second line waits where it will be
  let below = 23;
  if (lines.length) {
    setType(c, family, 600, 100, -0.05);
    const m = lines.map((l) => c.measureText(l));
    const [rise, fall] = [(m[0]?.actualBoundingBoxAscent ?? 71) / 100, (m.at(-1)?.actualBoundingBoxDescent ?? 0) / 100];
    let size = Math.min(lines.length === 1 ? 76 : 43, (ROOM * 100) / Math.max(...m.map((x) => x.width)));
    const place = () => {
      // capitals line up at the top; accents and tall scripts may rise a little above that, but not into the slot
      foot = Math.max(WORDS.top + size * 0.71, 36 + size * rise);
      below = Math.max(23, size * fall + 17);
      return foot + (lines.length - 1) * size * 0.94 + below;
    };
    while (place() > WORDS.foot && size > 12) size *= 0.97;
    setType(c, family, 600, size, -0.05);
    c.fillStyle = "#fff";
    c.globalAlpha = f.name.trim() ? 1 : 0.3;
    lines.forEach((l, i) => {
      if (i) foot += size * 0.94;
      c.fillText(l, LEFT - size * 0.05, foot);
    });
  }
  c.globalAlpha = 1;
  const small = [f.title?.trim(), f.city?.trim()].filter(Boolean).join(", ");
  if (!small) return;
  setType(c, family, 500, 100, -0.01);
  const size = Math.min(15.5, (ROOM * 100) / c.measureText(small).width);
  setType(c, family, 500, size, -0.01);
  c.fillStyle = "#a3a3a3";
  c.fillText(small, LEFT - 0.6, foot + below);
}

/* ---- the letter ---- */

/** The letter's box: it stands on the card's foot and runs off it. Card units. */
const LETTER = { left: 17, bottom: 452, height: 296, width: 334 } as const;
/** card units in one unit of the heat, whose letter is 240 high */
const UNIT = LETTER.height / 240;
/** what the masks cover: the card's lower part, and room round it for the heat to read from */
const AREA = { x: -60, y: 90, w: 420, h: 440 } as const;
const SHARP = 3; // pixels per card unit of the crisp mask
const SOFT = 0.75; // and of the blurred ones
const RADII = [4, 8, 14, 22, 30]; // the footer's
const STEM = 0.2; // a letter thinner than this share of its height is thickened to it (scripts Geist lacks)


/** The first letter or digit of a name as it is read, in capitals where the script has them. */
export function initialOf(name: string): string {
  const all = typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter().segment(name.trim())].map((s) => s.segment) : [...name.trim()];
  const first = all.find((g) => /[\p{L}\p{N}]/u.test(g)) ?? all[0] ?? "";
  const upper = first.toLocaleUpperCase();
  return [...upper].length > [...first].length ? first : upper;
}

type Mask = { sharp: WebGLTexture; soft: WebGLTexture; softest: WebGLTexture; edge: Float32Array; depth: Float32Array; wide: number; lean: boolean };

const sheet = (scale: number) => {
  const cv = document.createElement("canvas");
  cv.width = AREA.w * scale;
  cv.height = AREA.h * scale;
  const c = cv.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("no 2d canvas");
  return { cv, c };
};

/** White letter on black. An empty glyph is our B: the wordmark itself, with all but its B off the card. */
function drawLetter(c: Ctx, scale: number, glyph: string, family: string, thicken: number) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, AREA.w * scale, AREA.h * scale);
  c.setTransform(scale, 0, 0, scale, -AREA.x * scale, -AREA.y * scale);
  c.fillStyle = c.strokeStyle = "#fff";
  if (!glyph) {
    c.translate(LETTER.left, LETTER.bottom - LETTER.height);
    c.scale(UNIT, UNIT);
    c.fill(new Path2D(wordmark.path), "evenodd");
  } else {
    c.font = `900 200px ${family}, "Geist", system-ui, sans-serif`;
    c.letterSpacing = "0px";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const m = c.measureText(glyph);
    const [w, h] = [Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight), Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)];
    const k = Math.min((LETTER.height - thicken) / h, (LETTER.width - thicken) / w);
    c.translate(LETTER.left + thicken / 2 + m.actualBoundingBoxLeft * k, LETTER.bottom - thicken / 2 - m.actualBoundingBoxDescent * k);
    c.scale(k, k);
    c.fillText(glyph, 0, 0);
    if (thicken) {
      c.lineWidth = thicken / k;
      c.lineJoin = "miter";
      c.miterLimit = 2;
      c.strokeText(glyph, 0, 0);
    }
  }
  // an emoji, or anything else with colours of its own, counts as its silhouette
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillRect(0, 0, AREA.w * scale, AREA.h * scale);
  c.globalCompositeOperation = "destination-over";
  c.fillStyle = "#000";
  c.fillRect(0, 0, AREA.w * scale, AREA.h * scale);
}

/** Mean stroke width of a mask, in its pixels: twice the area over the length of the outline. */
function strokeOf(a: Float32Array, w: number, h: number): number {
  let [area, outline] = [0, 0];
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      const v = a[i] ?? 0;
      area += v;
      outline += Math.hypot((a[i + 1] ?? 0) - v, (a[i + w] ?? 0) - v);
    }
  return outline ? (2 * area) / outline : 0;
}

const red = (c: Ctx, w: number, h: number) => {
  const px = c.getImageData(0, 0, w, h).data;
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4] ?? 0;
  return a;
};

// Gaussian blur as three box passes each way (lib/mark/heat-blur.ts)
function gauss(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  let a: Float32Array = src;
  const b = new Float32Array(w * h);
  for (let k = 0; k < 3; k++) {
    box(a, b, w, h, r, true);
    if (a === src) a = new Float32Array(w * h);
    box(b, a, w, h, r, false);
  }
  return a;
}
function box(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, across: boolean) {
  const [len, lines, step, stride] = across ? [w, h, 1, w] : [h, w, w, 1];
  const inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * stride;
    const [first, last] = [src[base] ?? 0, src[base + (len - 1) * step] ?? 0];
    let sum = (r + 1) * first;
    for (let i = 1; i <= r; i++) sum += i < len ? (src[base + i * step] ?? 0) : last;
    for (let i = 0; i < len; i++) {
      dst[base + i * step] = sum * inv;
      const [add, sub] = [i + r + 1, i - r];
      sum += (add < len ? (src[base + add * step] ?? 0) : last) - (sub >= 0 ? (src[base + sub * step] ?? 0) : first);
    }
  }
}

/* ---- the heat ---- */

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uSharpA, uSoftA, uLastA, uSharpB, uSoftB, uLastB;
uniform vec2 uRes; uniform float uScale, uT, uMix, uInk, uUnit, uGuard, uCore; uniform int uSS;
uniform vec4 uArea, uB[4]; uniform vec2 uV[4];
uniform vec3 uBg;
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return .6 * vn(p) + .3 * vn(p * 2.1 + 3.7) + .1 * vn(p * 4.3 + 9.1); }
const vec3 RED = vec3(.843, .184, .129), ORANGE = vec3(.93, .45, .22),
           YELLOW = vec3(.965, .855, .459), MINT = vec3(.525, .851, .651), BLUE = vec3(.094, .416, .867);
vec3 ramp(float v, vec3 ink) {
  if (v > .74) return mix(RED, ink, smoothstep(.80, .86, v));
  if (v > .60) return mix(ORANGE, RED, smoothstep(.60, .74, v));
  if (v > .50) return mix(YELLOW, ORANGE, smoothstep(.50, .60, v));
  if (v > .40) return mix(BLUE, YELLOW, smoothstep(.40, .50, v));
  if (v > .25) return mix(MINT, BLUE, smoothstep(.25, .40, v));
  if (v > .08) return mix(uBg, MINT, smoothstep(.08, .25, v));
  return uBg;
}
float pick(float s, float a, vec4 m, float f) {
  if (s < 1.) return mix(a, m.r, s);
  if (s < 2.) return mix(m.r, m.g, s - 1.);
  if (s < 3.) return mix(m.g, m.b, s - 2.);
  if (s < 4.) return mix(m.b, m.a, s - 3.);
  return mix(m.a, f, min(s - 4., 1.));
}
float level(float s, vec2 uv) {
  float v = pick(s, texture(uSharpB, uv).r, texture(uSoftB, uv), texture(uLastB, uv).r);
  if (uMix < 1.) v = mix(pick(s, texture(uSharpA, uv).r, texture(uSoftA, uv), texture(uLastA, uv).r), v, uMix);
  return v;
}
vec4 shade(vec2 px) {
  vec2 card = px / uScale, w = card / uUnit;
  vec2 q = w + 44. * (vec2(fbm(w * .009 + vec2(uT * .9, 0.)), fbm(w * .009 + vec2(5.2, 1.3) - uT * .8)) - .5);
  float h = 0.; vec2 D = vec2(0.);
  for (int i = 0; i < 4; i++) {
    vec4 b = uB[i]; if (b.w <= 0.) continue;
    vec2 d = q - b.xy, v = uV[i];
    float sp = length(v); vec2 n = v / sp;
    float along = dot(d, n), perp = dot(d, vec2(-n.y, n.x));
    float st = 1. + min(sp * .004, .8);
    float k = b.w * exp(-((along * along) / (b.z * b.z * st * st) + (perp * perp) / (b.z * b.z)));
    h += k;
    D += k * (n * 28. + d / b.z * 24.);
  }
  h *= mix(.7, 1.1, fbm(w * .018 + vec2(-uT * .7, uT * .4)));
  // one letter turning into another goes through the heat everywhere at once
  h += 1.4 * sin(3.14159 * uMix) * step(uMix, .999);
  h = 1. - exp(-1.15 * h);
  D += h * 6. * (vec2(fbm(w * .012 + uT), fbm(w * .012 - uT + 3.3)) - .5);
  vec2 uv = ((w - D) * uUnit - uArea.xy) / uArea.zw;
  float v = level(h * 5., uv);
  float crisp = level(0., uv), hot = smoothstep(.05, .1, h);
  vec3 ink = vec3(uInk), heated = ramp(v, ink);
  // the footer's glow while it writes itself in: a hot stroke is red through its middle
  // The deeper in the fire, the further down the spectrum the stroke may cool, to orange and nearly to yellow. Capping the
  // coverage, not mixing in a colour, keeps every band in the spectrum's own order.
  float t = clamp((h - .6) / .4, 0., 1.);
  float cap = .745 - .27 * t * t * (3. - 2. * t), near = clamp(.5 + (cap - v) / .12, 0., 1.);
  float capped = mix(cap, v, near) - .06 * near * (1. - near);
  heated = mix(heated, ramp(min(capped, .77), ink), smoothstep(0., .14, h - mix(1., .34, uCore)));
  vec3 col = mix(mix(uBg, ink, crisp), heated, hot);
  float a = smoothstep(0., .1, v) * smoothstep(uGuard, uGuard + 10., card.y);
  return vec4(col, a);
}
void main() {
  vec2 corner = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - .5;
  vec4 s = vec4(0.);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    if (i >= uSS || j >= uSS) continue;
    vec4 c = shade(corner + (vec2(i, j) + .5) / float(uSS));
    s += vec4(c.rgb * c.a, c.a);
  }
  o = s / float(uSS * uSS); // premultiplied
}`;

type Heat = { gl: WebGL2RenderingContext; cv: HTMLCanvasElement; at: (n: string) => WebGLUniformLocation | null; masks: Map<string, Mask> };
let heat: Heat | null | undefined;

function start(): Heat | null {
  const cv = document.createElement("canvas");
  const gl = cv.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  // a lost context starts again at the next draw
  cv.addEventListener("webglcontextlost", () => void (heat = undefined));
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  ["uSharpA", "uSoftA", "uLastA", "uSharpB", "uSoftB", "uLastB"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(prog, n), i));
  const known = new Map<string, WebGLUniformLocation | null>();
  const at = (n: string) => {
    if (!known.has(n)) known.set(n, gl.getUniformLocation(prog, n));
    return known.get(n) ?? null;
  };
  return { gl, cv, at, masks: new Map() };
}

const KEPT = 12; // letters whose masks stay on the GPU

function maskOf({ gl, masks }: Heat, glyph: string, family: string): Mask {
  const key = `${family}/${glyph}`;
  const had = masks.get(key);
  if (had) {
    masks.delete(key);
    masks.set(key, had);
    return had;
  }
  const small = sheet(SOFT);
  const [w, h] = [small.cv.width, small.cv.height];
  drawLetter(small.c, SOFT, glyph, family, 0);
  let flat = red(small.c, w, h);
  let thicken = 0;
  if (glyph) {
    const lack = STEM * LETTER.height - strokeOf(flat, w, h) / SOFT;
    if (lack > 6) {
      thicken = Math.min(14, lack);
      drawLetter(small.c, SOFT, glyph, family, thicken);
      flat = red(small.c, w, h);
    }
  }
  const big = sheet(SHARP);
  drawLetter(big.c, SHARP, glyph, family, thicken);

  const texture = () => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    return t;
  };
  const sharp = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, big.cv);
  // half floats: in eight bits a wide blur has steps, and the spectrum shows every one of them
  const [four, last] = [new Float32Array(w * h * 4), new Float32Array(w * h)];
  let cur: Float32Array = flat;
  let prev = 0;
  RADII.forEach((r, l) => {
    const sigma = r * UNIT * SOFT;
    cur = gauss(cur, w, h, Math.sqrt(sigma * sigma - prev * prev));
    prev = sigma;
    for (let i = 0; i < cur.length; i++) {
      const v = (cur[i] ?? 0) / 255;
      if (l < 4) four[i * 4 + l] = v;
      else last[i] = v;
    }
  });
  const soft = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, four);
  const softest = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, last);

  // the letter's right-hand contour, row by row, where the heat hangs. A row without ink takes its neighbour's.
  // `depth` is how much ink there is to the left of it: a thin stem gets a small fire, or it would burn right through.
  const [edge, depth] = [new Float32Array(H), new Float32Array(H)];
  let [seen, deep] = [LETTER.left + 60, 60];
  for (let y = H - 1; y >= 0; y--) {
    const row = Math.round((y - AREA.y) * SOFT);
    if (row >= 0 && row < h)
      for (let x = Math.round((W - AREA.x) * SOFT); x > 0; x--)
        if ((flat[row * w + x] ?? 0) > 127) {
          let from = x;
          while (from > 0 && (flat[row * w + from] ?? 0) > 127) from--;
          [seen, deep] = [x / SOFT + AREA.x, (x - from) / SOFT];
          break;
        }
    edge[y] = seen;
    depth[y] = deep;
  }
  const mask = { sharp, soft, softest, edge, depth, wide: Math.max(...edge) - LETTER.left, lean: thicken > 0 };
  masks.set(key, mask);
  if (masks.size > KEPT) {
    const [oldest] = masks;
    if (oldest) {
      masks.delete(oldest[0]);
      for (const t of [oldest[1].sharp, oldest[1].soft, oldest[1].softest]) gl.deleteTexture(t);
    }
  }
  return mask;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where the heat is: it climbs the letter's right side as the name grows, then drifts there. x, y, radius, strength. */
function blobs({ edge, depth, wide, lean }: Mask, fill: number, t: number): [Float32Array, Float32Array, number] {
  // a wide mean of the contour, so a blob slides over a notch instead of jumping into it
  const near = (row: Float32Array, y: number) => {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += row[Math.round(Math.min(H - 1, Math.max(0, y + k * 9)))] ?? 0;
    return sum / 9;
  };
  const side = (y: number) => near(edge, y);
  const thin = (y: number) => Math.min(0.62 + 0.38 * smooth(78, 150, near(depth, y)), 0.7 + 0.3 * smooth(180, 260, wide), lean ? 0.72 : 1);
  const [y1, y2] = [372 + 26 * Math.sin(t * 0.42) + 60 * (1 - fill), 268 + 52 * Math.sin(t * 0.31 + 1.9) + 130 * (1 - fill)];
  // a thin stem keeps only the fire at its foot: a second one would burn a hole in its side
  const upper = smooth(95, 150, near(depth, y2));
  const x3 = 0.52 + 0.2 * Math.sin(t * 0.27 + 4);
  const list = [
    { x: side(y1) - 34 * (2 * thin(y1) - 1) + 14 * Math.sin(t * 0.37 + 1), y: y1, r: 73 * thin(y1), a: 2.1 * thin(y1) * smooth(0, 0.7, fill), v: 0.5 + 0.35 * Math.sin(t * 0.23) },
    { x: side(y2) - 6 + 8 * Math.sin(t * 0.5), y: y2, r: 44 * thin(y2), a: 0.95 * upper * smooth(0.25, 1, fill), v: -0.35 + 0.4 * Math.sin(t * 0.33) },
    { x: LETTER.left + (side(410) - LETTER.left) * x3, y: 424, r: 46, a: 0.8 * smooth(0.45, 1, fill), v: 1.2 + 0.4 * Math.sin(t * 0.29) },
  ];
  const [B, V] = [new Float32Array(16), new Float32Array(8)];
  list.forEach((b, i) => {
    B.set([b.x / UNIT, b.y / UNIT, b.r / UNIT, b.a], i * 4);
    V.set([Math.cos(b.v) * 90, Math.sin(b.v) * 90], i * 2);
  });
  // a thick stroke glows through its middle; a thin one keeps its middle white, or it would look like a ball stuck in the stem
  return [B, V, smooth(85, 140, near(depth, y1))];
}

/* ---- the card ---- */

/** the moment a still shows */
export const STILL = 6;
const MORPH = 0.75; // seconds from one initial to the next
type Shown = { glyph: string; was: string; since: number };
const shown = new WeakMap<object, Shown>();

/**
 * Draw the front into `c`, whose canvas is 1200 x 1696 on the badge and may be any size of the same shape. Returns whether
 * it would like to be drawn again: always, once there is a name, since the heat never stands still.
 */
export function drawHeat(c: CanvasRenderingContext2D, f: HeatFace, { family = FONT, still = false, samples }: HeatOptions = {}): boolean {
  const { width, height } = c.canvas;
  const scale = width / W;
  const glyph = initialOf(f.name);
  const fill = Math.min(1, Math.max(0, f.fill));
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  c.fillStyle = GROUND;
  c.fillRect(0, 0, width, height);

  let turning = false;
  if (heat === undefined) heat = start();
  if (heat) {
    const { gl, cv, at } = heat;
    let s = shown.get(c);
    if (!s || still) s = { glyph, was: glyph, since: -Infinity };
    else if (s.glyph !== glyph) s = { glyph, was: s.glyph, since: f.time };
    shown.set(c, s);
    const mix = smooth(0, MORPH, f.time - s.since);
    turning = mix < 1;
    const to = maskOf(heat, glyph, family);
    const from = turning ? maskOf(heat, s.was, family) : to;
    if (cv.width !== width || cv.height !== height) {
      cv.width = width;
      cv.height = height;
    }
    gl.viewport(0, 0, width, height);
    [from.sharp, from.soft, from.softest, to.sharp, to.soft, to.softest].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    const [B, V, core] = blobs(to, glyph ? fill : 0, f.time);
    gl.uniform4fv(at("uB"), B);
    gl.uniform2fv(at("uV"), V);
    gl.uniform1f(at("uCore"), core);
    gl.uniform4f(at("uArea"), AREA.x, AREA.y, AREA.w, AREA.h);
    gl.uniform2f(at("uRes"), width, height);
    gl.uniform1f(at("uScale"), scale);
    gl.uniform1f(at("uUnit"), UNIT);
    gl.uniform1f(at("uT"), f.time * 0.22);
    gl.uniform1f(at("uMix"), mix);
    gl.uniform1f(at("uGuard"), WORDS.foot + 5);
    gl.uniform1f(at("uInk"), glyph ? 0.1 + 0.9 * smooth(0, 0.14, fill) : 0.1);
    const bg = parseInt(GROUND.slice(1, 3), 16) / 255;
    gl.uniform3f(at("uBg"), bg, bg, bg);
    gl.uniform1i(at("uSS"), samples ?? (still || width < 900 ? 2 : 1)); // small cards need the bands averaged
    // nothing is drawn above the letter, so nothing is shaded there
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, width, Math.ceil(height - (WORDS.foot + 5) * scale));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    c.drawImage(cv, 0, 0);
  } else {
    // no WebGL: the letter alone, white and crisp
    const { cv, c: m } = sheet(SHARP);
    drawLetter(m, SHARP, glyph, family, 0);
    c.globalCompositeOperation = "lighten";
    c.globalAlpha = glyph ? 1 : 0.1;
    c.drawImage(cv, AREA.x * scale, AREA.y * scale, AREA.w * scale, AREA.h * scale);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
  c.setTransform(scale, 0, 0, scale, 0, 0);
  words(c, f, family);
  return !still && heat !== null && (turning || glyph !== "");
}
