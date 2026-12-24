// The Car card: the site's heat car, seen from above, dropping out of a column of heat that starts at the lanyard.
// The picture is not a flat photo. car.webp holds the car as clay (left half: its shading, right half: its silhouette) at
// the card's own 1200x1696, and the site's heat shader (public/f1/heatcar.html) colours it here, so it is never scaled up
// and the heat can arrive with the name. Without WebGL2 it falls back to two stills, car-dark.webp and car-hot.webp.
//
// Car: "Aston Martin F1 AMR23 2023" by Redgrund, CC BY 4.0, the model already used and credited in public/f1.

export type CarCard = {
  name: string;
  title: string;
  city: string;
  /** stands dimly where the name will go */
  unnamed: string;
  /** how much of the heat the name has earned, 0 to 1. Ease it outside; this draws exactly what it is given */
  fill: number;
  /** seconds. Hold it still for reduced motion */
  time: number;
};

export type CarAssets = { heat: ((fill: number, time: number) => HTMLCanvasElement) | null; dark: CanvasImageSource | null; hot: CanvasImageSource | null };

const W = 300;
const H = 424;
const PX = { w: 1200, h: 1696 } as const;
const GROUND = "#070707";

/* ---- the words: centred under the nose, on the line the lanyard and the car already make ---- */

const EDGE = 18;
const LAST = 380; // baseline of the name's last line; a large name sits higher, so a y or g clears the line below

/** One line for one word; otherwise the two lines that come out most even, so neither is longer than it must be. */
function nameLines(name: string): string[] {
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

function drawWords(ctx: CanvasRenderingContext2D, d: CarCard, font: string) {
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

/* ---- the card ---- */

/**
 * Draws the whole front into a 1200x1696 context. Returns true while it wants another frame: the heat keeps flowing
 * for as long as there is any. Nothing here allocates per frame except the text measuring.
 */
export function drawCar(ctx: CanvasRenderingContext2D, assets: CarAssets, d: CarCard, font: string): boolean {
  const fill = Math.max(0, Math.min(1, d.fill));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, PX.w, PX.h);
  if (assets.heat) ctx.drawImage(assets.heat(fill, d.time), 0, 0);
  else {
    if (assets.dark) ctx.drawImage(assets.dark, 0, 0, PX.w, PX.h);
    if (assets.hot && fill > 0) {
      ctx.globalAlpha = fill;
      ctx.drawImage(assets.hot, 0, 0, PX.w, PX.h);
      ctx.globalAlpha = 1;
    }
  }
  ctx.setTransform(PX.w / W, 0, 0, PX.h / H, 0, 0);
  drawWords(ctx, d, font);
  return fill > 0 && assets.heat !== null;
}

/* ---- the picture ---- */

const load = async (src: string) => {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
};

export async function loadCar(src: { car: string; dark: string; hot: string }): Promise<CarAssets> {
  const assets: CarAssets = { heat: null, dark: null, hot: null };
  const stills = async () => {
    assets.heat = null;
    [assets.dark, assets.hot] = await Promise.all([load(src.dark), load(src.hot)]);
  };
  // if the browser takes the context away later, the next frames use the stills
  assets.heat = await load(src.car).then((car) => startHeat(car, () => void stills().catch(() => {})), () => null);
  if (!assets.heat) await stills();
  return assets;
}

const VERT = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; uv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

// 13-tap gaussian, three texels wide, along `dir`
const BLUR = `#version 300 es
precision highp float; uniform sampler2D tex; uniform vec2 dir; in vec2 uv; out vec4 o;
void main(){ vec4 s = vec4(0.); float n = 0.; for (int i = -6; i <= 6; i++) { float x = float(i), w = exp(-x * x / 18.); s += texture(tex, uv + dir * x) * w; n += w; } o = s / n; }`;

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
// the site's cyclic spectrum: blue, pale blue, mint, yellow, red, back to blue
vec3 ramp(float u){ u = fract(u) * 5.;
  vec3 c0 = vec3(.094,.416,.867), c1 = vec3(.608,.749,.827), c2 = vec3(.525,.851,.651), c3 = vec3(.965,.855,.459), c4 = vec3(.843,.184,.129);
  float f = fract(u); f = f * f * (3. - 2. * f);
  return u < 1. ? mix(c0, c1, f) : u < 2. ? mix(c1, c2, f) : u < 3. ? mix(c2, c3, f) : u < 4. ? mix(c3, c4, f) : mix(c4, c0, f); }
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
  float melt = max(smoothstep(REST, REST - .2, y), hot * smoothstep(front - .34, front - .02, y) * smoothstep(1., .8, fill)) * hot;
  vec2 q = uv + vec2(fbm(vec2(uv.x * 4., y * 3. - t * .3)) - .5, 0.) * .03 * melt;
  vec4 c = level(melt * 4., q);
  float shade = melt > 0. ? c.r / max(c.a, 1e-3) : texture(L0, q).r;
  float v = PHASE + t / 14. + SPAN * y + .28 * texture(L5, q).a + .8 * mix(1., c.a, min(1., melt * 4.)) + SHADE * (shade - .5) * (1. - .6 * melt);
  vec3 cold = vec3(.012 + .2 * pow(shade, 2.6));
  vec3 lit = ramp(v);
  vec3 col = mix(cold, lit, hot);
  o = vec4(mix(vec3(.0275), col, mix(c.a, smoothstep(0., .72, c.a), min(1., melt * 4.))), 1.);
}`;

/** One WebGL2 context for every card on the page. The blurs are made once; a frame is a single pass. */
function startHeat(car: HTMLImageElement, lost: () => void): CarAssets["heat"] {
  const canvas = document.createElement("canvas");
  canvas.width = PX.w;
  canvas.height = PX.h;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", lost);
  const program = (frag: string) => {
    const p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(kind);
      if (!s) return null;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const tuned = HEAT.replace(/REST/g, ".33").replace("PHASE", ".1").replace("SPAN", "-.68").replace("SHADE", "-.5");
  const [unpack, blur, heat] = [program(UNPACK), program(BLUR), program(tuned)];
  if (!unpack || !blur || !heat) return null;

  const texture = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (w: number, h: number) => {
    const t = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  type Target = ReturnType<typeof target>;
  const pass = (to: Target, from: WebGLTexture | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, to.w, to.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const sheet = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, car);
  const [sharp, solid] = [target(PX.w, PX.h), target(PX.w, PX.h)];
  gl.useProgram(unpack);
  pass(sharp, sheet);
  gl.uniform1f(gl.getUniformLocation(unpack, "times"), 1);
  pass(solid, sheet);
  const levels = [solid];
  gl.useProgram(blur);
  const dir = gl.getUniformLocation(blur, "dir");
  // each level is half the last, and drawn out downwards, so the car melts along its length
  for (const [i, tall] of [1, 1.5, 2, 2.5, 1.5].entries()) {
    const [w, h] = [600 >> (i + 1), 848 >> (i + 1)];
    const [half, whole] = [target(w, h), target(w, h)];
    gl.uniform2f(dir, 1 / w, 0);
    pass(half, levels[i]!.t);
    gl.uniform2f(dir, 0, tall / h);
    pass(whole, half.t);
    levels.push(whole);
  }
  levels[0] = sharp;
  gl.useProgram(heat);
  levels.forEach((l, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, l.t);
    gl.uniform1i(gl.getUniformLocation(heat, `L${i}`), i);
  });
  const [uFill, uTime] = [gl.getUniformLocation(heat, "fill"), gl.getUniformLocation(heat, "t")];
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, PX.w, PX.h);
  return (fill, time) => {
    gl.uniform1f(uFill, fill);
    gl.uniform1f(uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}
