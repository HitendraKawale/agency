// The SF card's picture: the Golden Gate Bridge from high up, painted. One tower, its deck, cables, traffic and shadow are
// modelled here (1 unit is 10 metres, the deck a little wider than life), lit by a low sun and drawn flat, in three tones. That
// picture is then painted over: an anisotropic Kuwahara filter, which replaces every pixel with the calmest of eight petals
// round it, each stretched along the edge it lies on, so flat colour breaks into brush strokes that follow the forms.
// After Maxime Heckel, https://blog.maximeheckel.com/posts/on-crafting-painterly-shaders/, and the paper it explains
// (Kyprianidis et al., "Anisotropic Kuwahara Filtering with Polynomial Weighting Functions").
//
// The name builds the bridge: the tower comes up out of the water, the cables are strung, the deck goes out from the tower both
// ways, and once the name is whole the traffic starts. Every piece knows when it is due (`birth`), and the vertex shader does
// the rest, so building costs nothing on the page. The white wordmark is the masthead: it runs across the top of the card, on the
// far water, and the tower stands in front of it.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { PASS } from "@/lib/crew/pass";
import { wordmark } from "@/lib/mark/wordmark";

/* ---- the bridge, in tens of metres: x along it, y up, z across it. The tower stands at x 0 ---- */
const TALL = 23;
const DECK = 7; // the road's surface
const HALF = 2.5; // from the middle of the road to a cable
const REACH = 52; // how far the deck goes each way, past the edge of the card
const SPAN = 64; // half the main span, to where the cable is lowest
const HANG = 2.6; // between hangers

/** What a surface is made of; the shader gives each its lit, side and shaded colour. */
const STEEL = 0, ROAD = 1, WALK = 2, LINE = 3, STONE = 4, SAIL = 5, GLASS = 6, PAINT = 7;

/** Where the sun sends a shadow: this far along x and z for each unit it falls. */
const SUN = { x: 0.95, z: -0.55 } as const;

/** When each part of the work is done, as shares of a whole name. */
const WORK = { tower: [0, 0.4], cable: [0.3, 0.68], deck: [0.38, 0.84], cars: 0.97 } as const;

type Piece = { kind: number; birth: number; from?: "below" | "here" };

/** Mark a geometry with what it is, when it is due and where it grows from. */
function piece(g: THREE.BufferGeometry, { kind, birth, from = "here" }: Piece) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute("uv");
  flat.computeVertexNormals();
  flat.computeBoundingBox();
  const c = flat.boundingBox!.getCenter(new THREE.Vector3());
  const n = flat.getAttribute("position").count;
  const heart = new Float32Array(n * 3);
  const about = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    heart.set([c.x, c.y, c.z], i * 3);
    about.set([kind, birth, from === "below" ? 1 : 0], i * 3);
  }
  flat.setAttribute("heart", new THREE.BufferAttribute(heart, 3));
  flat.setAttribute("about", new THREE.BufferAttribute(about, 3));
  return flat;
}
const box = (x: number, y: number, z: number, w: number, h: number, d: number, p: Piece) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), p);
/** A square bar from one point to another. */
function bar(a: THREE.Vector3, b: THREE.Vector3, thick: number, p: Piece) {
  const d = b.clone().sub(a);
  const g = new THREE.BoxGeometry(thick, d.length(), thick);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return piece(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), p);
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const share = ([from, to]: readonly [number, number], at: number) => from + (to - from) * at;

/** The main cable's height: a parabola over the main span, a straighter fall to the shore on the other side. */
const cable = (x: number) => {
  const top = TALL - 0.35;
  const low = DECK + 1.1;
  if (x >= 0) return low + (top - low) * (1 - x / SPAN) ** 2;
  return top + (x / 36) * (top - low) + ((x / 36) ** 2 + x / 36) * 1.2;
};

/** The tower apart from the rest, because it alone throws its shadow on the road. */
function bridgeGeometry() {
  let all: THREE.BufferGeometry[] = [];
  const up = (y: number): Piece => ({ kind: STEEL, birth: share(WORK.tower, y / TALL) * 0.5, from: "below" });

  // the tower: two legs that step in as they rise, each step fluted, on a pier in the water
  const steps = [[0, 7.6, 1.75, 1.3], [7.6, 12.2, 1.5, 1.12], [12.2, 16.4, 1.28, 0.96], [16.4, 20, 1.08, 0.82], [20, 22.4, 0.9, 0.7]] as const;
  all.push(box(0, 0.35, 0, 5.2, 0.9, 9, { kind: STONE, birth: 0, from: "below" }));
  for (const side of [-1, 1]) {
    const z = side * HALF;
    for (const [from, to, w, d] of steps) {
      const [y, h] = [(from + to) / 2, to - from];
      all.push(box(0, y, z, w, h, d, up(y)));
      // flutes: a narrower rib proud of each face
      all.push(box(0, y - 0.12, z, w + 0.24, h - 0.24, d * 0.42, up(y)));
      all.push(box(0, y - 0.12, z, w * 0.42, h - 0.24, d + 0.24, up(y)));
    }
    all.push(box(0, 22.75, z, 0.62, 0.8, 0.5, up(22.7)));
  }
  // the struts between them: a cap, a ribbed face, and a shallower one at each step up
  for (const [y, h] of [[21.3, 1.5], [17.2, 1.35], [13, 1.35], [9.1, 1.45]] as const) {
    all.push(box(0, y, 0, 0.74, h, HALF * 2 - 0.8, up(y)));
    all.push(box(0, y + h / 2 + 0.07, 0, 0.98, 0.16, HALF * 2 - 0.7, { ...up(y), kind: WALK }));
    for (let i = -6; i <= 6; i++) all.push(box(0, y - 0.1, i * 0.29, 0.94, h - 0.32, 0.12, up(y)));
  }
  // below the road they are crossed instead
  for (const [a, b] of [[1, 5.6], [5.6, 1]] as const) all.push(bar(v(0, a, -HALF), v(0, b, HALF), 0.42, up(3)));

  const tower = mergeGeometries(all);
  all = [];

  const due = (x: number) => share(WORK.deck, Math.abs(x) / REACH) * 0.93;
  const strung = (x: number) => share(WORK.cable, Math.abs(x) / REACH) * 0.93;
  const LONG = HANG;
  for (let x = -REACH + 0; x < REACH; x += LONG) {
    const mid = x + LONG / 2;
    const at = (kind: number): Piece => ({ kind, birth: due(mid) });
    all.push(box(mid, DECK - 0.14, 0, LONG, 0.28, HALF * 2 - 0.9, at(ROAD)));
    for (const side of [-1, 1]) {
      const z = side * (HALF - 0.12);
      all.push(box(mid, DECK - 0.08, z, LONG, 0.4, 0.66, at(WALK)));
      const edge = side * (HALF + 0.27);
      // the railing, and the stiffening truss under it
      all.push(box(mid, DECK + 0.43, edge, LONG, 0.09, 0.09, at(STEEL)));
      for (let i = 0; i < 5; i++) all.push(box(x + (i + 0.5) * (LONG / 5), DECK + 0.25, edge, 0.07, 0.34, 0.07, at(STEEL)));
      all.push(box(mid, DECK - 0.24, edge, LONG, 0.42, 0.16, at(STEEL)));
      all.push(box(mid, DECK - 1.72, edge, LONG, 0.26, 0.16, at(STEEL)));
      all.push(box(x, DECK - 1, edge, 0.17, 1.5, 0.14, at(STEEL)));
      all.push(bar(v(x, DECK - 1.66, edge), v(mid, DECK - 0.4, edge), 0.15, at(STEEL)));
      all.push(bar(v(mid, DECK - 0.4, edge), v(x + LONG, DECK - 1.66, edge), 0.15, at(STEEL)));
      // the cable, and the pair of ropes it holds the deck by
      const c: Piece = { kind: STEEL, birth: strung(mid) };
      all.push(bar(v(x, cable(x), side * HALF), v(x + LONG, cable(x + LONG), side * HALF), 0.4, c));
      if (Math.abs(x) > 1 && cable(x) > DECK + 0.6) all.push(bar(v(x, DECK, side * HALF), v(x, cable(x), side * HALF), 0.15, { kind: STEEL, birth: strung(x) + 0.05 }));
    }
    for (const z of [-1, 0, 1]) all.push(box(mid, DECK + 0.012, z * 0.68, z ? LONG * 0.42 : LONG, 0.02, z ? 0.06 : 0.09, at(LINE)));
  }
  return { tower, rest: mergeGeometries(all) };
}

/* ---- what moves ---- */

function carGeometry() {
  const p = (kind: number): Piece => ({ kind, birth: -1 });
  return mergeGeometries([
    box(0, 0.2, 0, 0.98, 0.24, 0.44, p(PAINT)),
    box(-0.05, 0.4, 0, 0.54, 0.2, 0.38, p(GLASS)),
    box(-0.05, 0.52, 0, 0.5, 0.05, 0.36, p(PAINT)),
  ]);
}
function boatGeometry() {
  const p = (kind: number): Piece => ({ kind, birth: -1 });
  const sail = (pts: [number, number][], z: number) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    return piece(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }).translate(0, 0, z), p(SAIL));
  };
  const hull = new THREE.Shape([[-1, 0.32], [1.15, 0.36], [0.7, 0], [-0.85, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  return mergeGeometries([
    piece(new THREE.ExtrudeGeometry(hull, { depth: 0.56, bevelEnabled: false }).translate(0, 0, -0.28), p(SAIL)),
    box(0, 0.4, 0, 1.5, 0.05, 0.36, p(STEEL)),
    sail([[0.05, 0.55], [0.05, 3.1], [-1, 0.6]], 0),
    sail([[0.16, 2.7], [1.05, 0.5], [0.16, 0.6]], 0),
  ]);
}

/* ---- the colours ---- */
const rgb = (hex: string) => `vec3(${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join()})`;
const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .5 * vn(p) + .3 * vn(p * 2.03 + 7.1) + .2 * vn(p * 4.1 + 3.7); }
// one dab of a loaded brush after another: cells with soft borders nowhere, each its own strength, 0 to 1. They stay on the
// surface they are painted on, so nothing boils when the view turns
float dabs(vec2 p){ p += .5 * vec2(vn(p * 1.7), vn(p * 1.7 + 5.)); vec2 i = floor(p), f = fract(p); float best = 9., who = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); vec2 c = g + vec2(h21(i + g), h21(i + g + 31.7)) - f; float d = dot(c, c); if (d < best) { best = d; who = h21(i + g + 11.3); } }
  return who; }`;

const PIECE_VERT = /* glsl */ `
attribute vec3 heart, about;
uniform float build; uniform vec2 sun; uniform float fall; // fall: the height a shadow lands on, or less than 0 for the thing itself
varying vec3 vN, vW; varying float vKind, vId;
void main(){
  vec3 p = position;
  float up = about.y < 0. ? 1. : clamp((build - about.y) / .13, 0., 1.);
  // it arrives with a little weight: past its place and back
  float k = 1. - up, s = 1. - k * k * (2.4 * k - 1.4);
  if (about.z > .5) p.y -= (1. - s) * 9.; else { p = heart + (p - heart) * s; p.y += (1. - s) * 2.2; }
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix; vId = instanceMatrix[3].z + float(gl_InstanceID) * 1.7;
  #else
  vId = 0.;
  #endif
  vec4 w = m * vec4(p, 1.);
  vN = normalize(mat3(m) * normal); vKind = about.x;
  if (up <= 0.) w.xyz = vec3(0., -500., 0.);
  vW = w.xyz;
  if (fall >= 0. && up > 0.) { float h = max(w.y - fall, 0.); w.xyz = vec3(w.x + sun.x * h, fall + .03, w.z + sun.y * h); }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PIECE_FRAG = /* glsl */ `
varying vec3 vN, vW; varying float vKind, vId;
${NOISE}
void main(){
  if (vW.y < -.02) discard; // still under the water
  int kind = int(vKind + .5);
  vec3 top, lit, dim; // what faces up, what the sun is on, what it is not
  if (kind == ${STEEL}) { top = ${rgb("#ffb066")}; lit = ${rgb("#ff5316")}; dim = ${rgb("#5c1226")}; }
  else if (kind == ${ROAD}) { top = ${rgb("#8d8fae")}; lit = ${rgb("#4e4a72")}; dim = ${rgb("#23204a")}; }
  else if (kind == ${WALK}) { top = ${rgb("#ffe9d2")}; lit = ${rgb("#f7b58f")}; dim = ${rgb("#7d4258")}; }
  else if (kind == ${LINE}) { top = lit = dim = ${rgb("#fff3df")}; }
  else if (kind == ${STONE}) { top = ${rgb("#f3d9c4")}; lit = ${rgb("#c9a29a")}; dim = ${rgb("#54446b")}; }
  else if (kind == ${SAIL}) { top = ${rgb("#ffffff")}; lit = ${rgb("#fffaf2")}; dim = ${rgb("#ffe3cf")}; }
  else if (kind == ${GLASS}) { top = ${rgb("#2a2d55")}; lit = ${rgb("#3c4677")}; dim = ${rgb("#1b1c3d")}; }
  else { // a car's paint
    float c = fract(vId * .371);
    top = c < .3 ? ${rgb("#fff6ea")} : c < .5 ? ${rgb("#ffc53d")} : c < .72 ? ${rgb("#4fb3d9")} : c < .88 ? ${rgb("#e8452c")} : ${rgb("#2f8f7a")};
    lit = top * .86; dim = top * vec3(.5, .46, .62); }
  vec3 n = normalize(vN);
  vec3 col = n.y > .6 ? top : (-n.x > abs(n.z) * .8 ? lit : n.x > .6 ? dim : n.z > 0. ? dim : lit);
  // the paint: two sizes of dab, loaded with light, with rust, and now and then with almost nothing
  vec2 on = abs(n.y) > .6 ? vW.xz * vec2(.8, 1.3) : vec2(vW.x + vW.z, vW.y * .55);
  float big = dabs(on * 1.15), small = dabs(on * 2.9 + 17.);
  float load = big * .6 + small * .4;
  if (kind == ${STEEL}) {
    // the sun is still on the top of the tower; the foot stands in the blue light off the water
    col *= mix(.72, 1.12, smoothstep(2., 20., vW.y));
    col = mix(col, ${rgb("#ffa13d")}, smoothstep(.66, .9, load) * (n.z > .5 ? .12 : .75));
    col = mix(col, ${rgb("#a41c17")}, smoothstep(.36, .16, load) * (n.z > .5 ? .5 : .8));
    col = mix(col, n.z > .5 ? ${rgb("#1d0a1f")} : ${rgb("#7a1420")}, smoothstep(.3, .08, small) * .8);
    col = mix(col, ${rgb("#27509c")}, smoothstep(6., 0., vW.y) * .35);
  } else col *= .78 + .42 * load;
  gl_FragColor = vec4(col, 1.);
}`;
/** A shadow multiplies whatever it lands on, once. */
const SHADE_FRAG = /* glsl */ `
uniform vec3 shade; uniform float strip; varying vec3 vN, vW; varying float vKind, vId;
void main(){ if (vW.y < .05) discard; gl_FragColor = vec4(shade, 1.); }`;

const FLAT_VERT = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FRAG = /* glsl */ `
uniform float t; uniform vec4 boats[3]; varying vec3 vW;
${NOISE}
void main(){
  vec2 p = vW.xz;
  // the tide runs out under the bridge, and the strokes lie along it and curl
  vec2 q = vec2(p.x * .55 + p.y * .83, -p.x * .83 + p.y * .55);
  q += 5. * (vec2(fbm(p * .07 + t * .012), fbm(p * .07 + 9. - t * .01)) - .5);
  float wide = dabs(vec2(q.x * .13 - t * .035, q.y * .52)), thin = dabs(vec2(q.x * .3 - t * .07, q.y * 1.25 + 4.));
  float swell = fbm(q * vec2(.06, .16) - vec2(t * .02, 0.));
  float nearer = p.y - p.x;
  vec3 deep = ${rgb("#1049a8")}, mid = ${rgb("#1f6ed6")}, pale = ${rgb("#4f9df0")};
  float n = swell * .75 + wide * .22 + thin * .12;
  vec3 col = mix(deep, mid, smoothstep(.36, .58, n));
  col = mix(col, pale, smoothstep(.62, .78, n) * .85);
  col = mix(col, ${rgb("#9fd0ff")}, step(.95, thin) * smoothstep(.5, .7, n) * .6);
  // deeper where the white print is
  col *= mix(1., .7, max(smoothstep(8., 34., nearer), smoothstep(-26., -44., nearer)));
  for (int i = 0; i < 3; i++) {
    vec2 d = p - boats[i].xy; float c = cos(boats[i].z), s = sin(boats[i].z);
    vec2 b = vec2(c * d.x - s * d.y, s * d.x + c * d.y); float back = -b.x - .5;
    float arm = abs(abs(b.y) - back * .16 - .12);
    col = mix(col, vec3(.93, .97, 1.), step(0., back) * smoothstep(.34, .05, arm) * smoothstep(6., 0., back) * .9);
  }
  gl_FragColor = vec4(col, 1.);
}`;
/** The wordmark, straight on the card in its own units (300 by 424), behind everything that stands. */
const MARK_VERT = /* glsl */ `void main(){ gl_Position = vec4(position.x / ${PASS.width / 2}. - 1., 1. - position.y / ${PASS.height / 2}., 0., 1.); }`;
const MARK_FRAG = /* glsl */ `void main(){ gl_FragColor = vec4(1.); }`;
/** Fog comes in from the ocean as a bank of lumpy puffs, solid enough for the road to go into. The side towards the sun is
 * cream, the far side takes the blue of the water, and the hollows are nearly violet; the brush does the rest. */
const FOG_VERT = /* glsl */ `
uniform float t; varying vec3 vN, vP; varying float vLow;
${NOISE}
void main(){
  vec4 c = instanceMatrix * vec4(0., 0., 0., 1.), w = instanceMatrix * vec4(position, 1.);
  vec3 n = normalize(position); vec3 q = w.xyz * .55;
  float lump = vn(q.xy + q.z * 1.3 + t * .05) + .5 * vn(q.zy * 2.1 - t * .06 + 9.);
  w.xyz += n * (lump - .72) * .55 * length(w.xyz - c.xyz);
  vN = n; vP = w.xyz; vLow = (w.y - c.y) / max(length(instanceMatrix[1].xyz), .001);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FOG_FRAG = /* glsl */ `
varying vec3 vN, vP; varying float vLow;
${NOISE}
void main(){
  if (vP.y < 0.) discard;
  vec3 n = normalize(vN + 1.1 * (vec3(vn(vP.xz * .9), vn(vP.xy * .9 + 7.), vn(vP.zy * .9 + 3.)) - .5));
  float lit = .44 + .42 * dot(n, normalize(vec3(-.75, .62, -.1))) + .03 * vP.y + .2 * (dabs(vec2(vP.x + vP.z, vP.y * 1.4 - vP.z) * .6) - .5);
  vec3 col = mix(${rgb("#4f74cf")}, ${rgb("#9fb2ec")}, smoothstep(.08, .32, lit));
  col = mix(col, ${rgb("#dcdcf4")}, smoothstep(.32, .52, lit));
  col = mix(col, ${rgb("#fff1e0")}, smoothstep(.56, .8, lit));
  gl_FragColor = vec4(col, 1.);
}`;
const PUFFS = 150;

/* ---- the painting: full-screen passes ---- */
const QUAD = /* glsl */ `varying vec2 uv0; void main(){ uv0 = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
/** Which way the picture changes at each pixel, from its slopes (Sobel), kept as the structure tensor so it can be averaged. */
const SLOPES = /* glsl */ `
uniform sampler2D tex; uniform vec2 px; varying vec2 uv0;
vec3 at(float x, float y){ return texture2D(tex, uv0 + px * vec2(x, y)).rgb; }
void main(){
  vec3 a = at(-1., -1.), b = at(0., -1.), c = at(1., -1.), d = at(-1., 0.), e = at(1., 0.), f = at(-1., 1.), g = at(0., 1.), h = at(1., 1.);
  vec3 u = (c + 2. * e + h - a - 2. * d - f) * .25, w = (f + 2. * g + h - a - 2. * b - c) * .25;
  gl_FragColor = vec4(dot(u, u), dot(w, w), dot(u, w), 1.);
}`;
const SOFTEN = /* glsl */ `
uniform sampler2D tex; uniform vec2 dir; varying vec2 uv0;
void main(){ vec3 s = vec3(0.); float n = 0.; for (int i = -5; i <= 5; i++) { float x = float(i), k = exp(-x * x / 9.); s += texture2D(tex, uv0 + dir * x).rgb * k; n += k; } gl_FragColor = vec4(s / n, 1.); }`;
/** The brush: points spread evenly over a disc (a sunflower's), each with its share in the eight petals round the middle. They
 * are worked out once, here, so the shader only reads the picture and adds up. */
const BRISTLES = (() => {
  const count = 60;
  const [zeta, eta] = [0.22, 1.2];
  const row = (n: readonly number[]) => `vec4(${n.map((x) => x.toFixed(5)).join()})`;
  const [at, even, odd]: [string[], string[], string[]] = [[], [], []];
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    const petals = Array.from({ length: 8 }, (_, k) => {
      const turn = (k * Math.PI) / 4;
      const [u, w] = [x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn)];
      return Math.max(0, u + zeta - eta * w * w) ** 2;
    });
    const sum = petals.reduce((m, n) => m + n, 1e-5);
    const share = petals.map((n) => (n / sum) * Math.exp(-3.125 * r * r));
    at.push(`vec2(${x.toFixed(5)},${y.toFixed(5)})`);
    even.push(row(share.slice(0, 4)));
    odd.push(row(share.slice(4)));
  }
  return `const int COUNT = ${count};
const vec2 AT[COUNT] = vec2[COUNT](${at.join()});
const vec4 EVEN[COUNT] = vec4[COUNT](${even.join()});
const vec4 ODD[COUNT] = vec4[COUNT](${odd.join()});`;
})();
const PAINT_FRAG = /* glsl */ `
uniform sampler2D tex, slopes; uniform vec2 px; uniform float radius; varying vec2 uv0;
${BRISTLES}
void main(){
  vec3 g = texture2D(slopes, uv0).xyz;
  float half_ = .5 * (g.x + g.y), root = sqrt(max(half_ * half_ - (g.x * g.y - g.z * g.z), 0.));
  float l1 = half_ + root, l2 = half_ - root;
  vec2 along = vec2(l1 - g.x, -g.z);
  along = dot(along, along) > 1e-12 ? normalize(along) : vec2(0., 1.);
  float flatness = l1 + l2 > 1e-9 ? (l1 - l2) / (l1 + l2) : 0.;
  // the brush is longer along the stroke and thinner across it, the surer the direction
  float stretch = 1. + .6 * flatness;
  vec2 u = along * radius * stretch * px, v = vec2(-along.y, along.x) * radius / stretch * px;
  // petal k's colours are the k-th column: red, green, blue, and the squares of all three together
  mat4 a = mat4(0.), b = mat4(0.); vec4 wa = vec4(0.), wb = vec4(0.);
  for (int i = 0; i < COUNT; i++) {
    vec3 c = texture2D(tex, uv0 + u * AT[i].x + v * AT[i].y).rgb;
    vec4 col = vec4(c, dot(c, c));
    a += outerProduct(col, EVEN[i]); b += outerProduct(col, ODD[i]);
    wa += EVEN[i]; wb += ODD[i];
  }
  vec4 o = vec4(0.);
  for (int k = 0; k < 4; k++) {
    vec4 m = a[k] / wa[k], n = b[k] / wb[k];
    // the calmer a petal, the more it counts, steeply
    float w = 1. / (1. + pow(127. * sqrt(max(m.a - dot(m.rgb, m.rgb), 0.)), 6.));
    o += vec4(m.rgb * w, w);
    w = 1. / (1. + pow(127. * sqrt(max(n.a - dot(n.rgb, n.rgb), 0.)), 6.));
    o += vec4(n.rgb * w, w);
  }
  gl_FragColor = vec4(o.rgb / max(o.a, 1e-20), 1.);
}`;
/** Light across the paint: it stands up a little where strokes meet, on a canvas with a weave. */
const VARNISH = /* glsl */ `
uniform sampler2D tex; uniform vec2 px, size; varying vec2 uv0;
${NOISE}
float lum(vec2 p){ return dot(texture2D(tex, p).rgb, vec3(.299, .587, .114)); }
void main(){
  vec3 c = texture2D(tex, uv0).rgb;
  float ridge = lum(uv0 + px * vec2(-1.5, 1.5)) - lum(uv0 - px * vec2(-1.5, 1.5));
  vec2 p = uv0 * size;
  float weave = (sin(p.x * 1.9) * sin(p.y * 1.9)) * .5 + (vn(p * .8) - .5);
  c += clamp(ridge, -.2, .2) * .35 + weave * .022;
  float g = dot(c, vec3(.2125, .7154, .0721));
  c = mix(vec3(g), c, 1.15);
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;

/* ---- the scene ---- */

/** Isometric. `wide` is how much of the picture's plane the card shows across, and `off` how far its centre is from the middle of
 * the tower: the tower's cap crosses the wordmark, and the deck leaves the card above the name. */
const VIEW = { from: new THREE.Vector3(-1, 0.8165, 1), wide: 36, off: [4.4, -4.1] as const };
/** The wordmark's left margin and top, in the card's units. */
const MARK = { x: 18, y: 46 };
/** x, z, heading, and how fast each boat sails */
const BOATS = [[11.5, 8.8, 0.5, 0.16], [17.5, 7.2, 0.4, 0.12], [0.5, -20, 0.62, 0.14]] as const;
/** Each puff: how far along the bank it starts, how far to its side, its height and its size. Seeded, so the card is the same
 * every time. */
const puffs = (() => {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: PUFFS }, () => {
    const [along, side, lift] = [next(), (next() + next() + next()) / 1.5 - 1, next()];
    return { along, side, lift: lift * lift, size: 1.15 + 2 * next() * (1 - 0.45 * lift) };
  });
})();
/** The bank, from in front of the far end of the road to the water behind the tower. */
const BANK = { from: [31, 6], to: [-14, -25], wide: 6.5 } as const;
const LANES = [-1.02, -0.34, 0.34, 1.02] as const;
const CARS = 15;

export type SfScene = {
  canvas: HTMLCanvasElement;
  render: (delta: number, still: boolean) => void;
  follow: (fill: number, still: boolean) => void;
  point: (at: { x: number; y: number } | null) => void;
  begin: () => void;
  dispose: () => void;
};

export function startSfScene(width: number, height: number): SfScene {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.autoClear = false;
  // every colour here is already what the screen should show
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const shared = { t: { value: 0 }, build: { value: 0 }, sun: { value: new THREE.Vector2(SUN.x, SUN.z) } };
  const boatsAt = BOATS.map(() => new THREE.Vector4());
  const scene = new THREE.Scene();
  const add = <T extends THREE.Object3D>(o: T, order: number) => {
    o.renderOrder = order;
    o.frustumCulled = false;
    scene.add(o);
    return o;
  };

  const ground = new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2);
  add(new THREE.Mesh(ground, new THREE.ShaderMaterial({ vertexShader: FLAT_VERT, fragmentShader: WATER_FRAG, uniforms: { t: shared.t, boats: { value: boatsAt } }, depthWrite: false })), 0);

  const shapes = SVGLoader.createShapes(new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${wordmark.path}"/></svg>`).paths[0]!);
  const k = (PASS.width - MARK.x * 2) / wordmark.width;
  const markShape = new THREE.ShapeGeometry(shapes).scale(k, k, 1).translate(MARK.x, MARK.y, 0);
  add(new THREE.Mesh(markShape, new THREE.ShaderMaterial({ vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, side: THREE.DoubleSide, depthWrite: false, depthTest: false })), 2.7);

  const solid = new THREE.ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, uniforms: { ...shared, fall: { value: -1 } }, side: THREE.DoubleSide });
  /** Everything's shadow on one level; the stencil keeps two shadows from being darker than one. */
  const shadow = (level: number, colour: string, ref: number) => {
    const m = new THREE.ShaderMaterial({
      vertexShader: PIECE_VERT, fragmentShader: SHADE_FRAG, side: THREE.DoubleSide, depthWrite: false, transparent: true,
      uniforms: { ...shared, fall: { value: level }, shade: { value: new THREE.Color().setStyle(colour, THREE.LinearSRGBColorSpace) }, strip: { value: 0 } },
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      stencilWrite: true, stencilRef: ref, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    });
    return m;
  };
  const onWater = shadow(0, "#3a3f96", 1);

  const bridge = bridgeGeometry();
  for (const g of [bridge.tower, bridge.rest]) {
    add(new THREE.Mesh(g, onWater), 2);
    add(new THREE.Mesh(g, solid), 3);
  }
  const fog = add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({ vertexShader: FOG_VERT, fragmentShader: FOG_FRAG, uniforms: { t: shared.t } }), PUFFS), 3);

  const cars = add(new THREE.InstancedMesh(carGeometry(), solid, CARS), 3);
  const boats = add(new THREE.InstancedMesh(boatGeometry(), solid, BOATS.length), 3);
  const boatShade = add(new THREE.InstancedMesh(boats.geometry, onWater, BOATS.length), 2);
  boatShade.instanceMatrix = boats.instanceMatrix;

  // the tower's own shadow across the road: only what stands above it, and only where there is road
  const tower = shadow(DECK, "#4a4682", 2);
  tower.fragmentShader = /* glsl */ `uniform vec3 shade; uniform vec2 sun; uniform float fall; varying vec3 vN, vW; varying float vKind, vId;
    void main(){ float h = vW.y - fall; if (h < .6 || abs(vW.z + sun.y * h) > ${(HALF + 0.2).toFixed(2)}) discard; gl_FragColor = vec4(shade, 1.); }`;
  add(new THREE.Mesh(bridge.tower, tower), 3.04);

  const camera = new THREE.OrthographicCamera(-VIEW.wide / 2, VIEW.wide / 2, (VIEW.wide / 2) * (height / width), (-VIEW.wide / 2) * (height / width), 1, 400);
  const sway = { x: 0, y: 0, tx: 0, ty: 0 };
  const aim = new THREE.Vector3();
  const look = () => {
    camera.position.copy(VIEW.from).applyAxisAngle(aim.set(0, 1, 0), sway.x * 0.07).setY(VIEW.from.y + sway.y * 0.09).normalize().multiplyScalar(160);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    // the tower's middle stays where it is on the card, so the picture turns about it
    aim.set(0, 11, 0).applyMatrix4(camera.matrixWorldInverse);
    const [x, y] = [aim.x + VIEW.off[0], aim.y + VIEW.off[1]];
    camera.left = x - VIEW.wide / 2;
    camera.right = x + VIEW.wide / 2;
    const tall = (VIEW.wide * height) / width;
    camera.top = y + tall / 2;
    camera.bottom = y - tall / 2;
    camera.updateProjectionMatrix();
  };

  const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, type: THREE.HalfFloatType, ...o });
  const drawn = rt({ depthBuffer: true, stencilBuffer: true, samples: 4 });
  const [slope, soft, paint] = [rt(), rt(), rt()];
  const px = new THREE.Vector2(1 / width, 1 / height);
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  quad.frustumCulled = false;
  const flat = new THREE.Camera();
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const steps = [
    { to: slope, by: pass(SLOPES, { tex: { value: drawn.texture }, px: { value: px } }) },
    { to: soft, by: pass(SOFTEN, { tex: { value: slope.texture }, dir: { value: new THREE.Vector2(px.x, 0) } }) },
    { to: slope, by: pass(SOFTEN, { tex: { value: soft.texture }, dir: { value: new THREE.Vector2(0, px.y) } }) },
    { to: paint, by: pass(PAINT_FRAG, { tex: { value: drawn.texture }, slopes: { value: slope.texture }, px: { value: px }, radius: { value: width / 78 } }) },
    { to: null, by: pass(VARNISH, { tex: { value: paint.texture }, px: { value: px }, size: { value: new THREE.Vector2(width, height) } }) },
  ] as const;

  let time = 0;
  let goal = 0;
  // the traffic's own clock: it pulls away when the bridge is whole and stops when it is not
  const road = { at: 0, speed: 0 };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const where = new THREE.Vector3();
  const puffSize = new THREE.Vector3();
  const place = () => {
    for (let i = 0; i < CARS; i++) {
      const lane = i % LANES.length;
      const way = lane < 2 ? 1 : -1; // they keep to the right
      const long = REACH * 2 - 6;
      const x = ((((i * 23.7 + way * road.at * (1.5 + 0.18 * lane)) % long) + long) % long) - long / 2;
      e.set(0, way > 0 ? 0 : Math.PI, 0);
      const there = shared.build.value >= WORK.cars ? 1 : 0;
      cars.setMatrixAt(i, m.compose(where.set(x, there ? DECK : -400, LANES[lane]!), q.setFromEuler(e), one));
    }
    cars.instanceMatrix.needsUpdate = true;
    BOATS.forEach(([x, z, turn, speed], i) => {
      // out and back over a couple of minutes, so a boat never jumps
      const run = Math.sin(time * speed * 0.22 + i) * 3.2;
      const [bx, bz] = [x + Math.cos(turn) * run, z - Math.sin(turn) * run];
      e.set(0.1 * Math.sin(time * 0.9 + i * 2), turn, 0.035 * Math.sin(time * 1.2 + i));
      boats.setMatrixAt(i, m.compose(where.set(bx, 0.05, bz), q.setFromEuler(e), one));
      boatsAt[i]!.set(bx, bz, turn, 0);
    });
    boats.instanceMatrix.needsUpdate = true;
    puffs.forEach((p, i) => {
      const u = (p.along + time * 0.0045) % 1;
      // thick until there is a bridge to see; then it draws back to the far end of the road and leaves wisps behind the tower
      const bridge = shared.build.value;
      const keep = 1 - bridge * THREE.MathUtils.smoothstep(u, 0.2, 0.62) * (0.5 + 0.5 * p.lift);
      const size = p.size * keep * (1 + 0.25 * (1 - bridge)) * Math.min(1, u * 9, (1 - u) * 9);
      const mid = Math.sin(u * 9 + i * 0.01) * 1.6;
      where.set(BANK.from[0] + (BANK.to[0] - BANK.from[0]) * u + p.side * BANK.wide * 0.57 + mid, p.lift * 5.2 * (1 - Math.abs(p.side)) + 0.2, BANK.from[1] + (BANK.to[1] - BANK.from[1]) * u - p.side * BANK.wide * 0.82);
      fog.setMatrixAt(i, m.compose(where, q.identity(), puffSize.set(size * 1.35, size, size * 1.35)));
    });
    fog.instanceMatrix.needsUpdate = true;
  };

  return {
    canvas,
    follow: (fill) => void (goal = fill),
    begin: () => {
      shared.build.value = 0;
      goal = 0;
    },
    point: (p) => {
      sway.tx = p?.x ?? 0;
      sway.ty = p?.y ?? 0;
    },
    render: (delta, still) => {
      const b = shared.build;
      if (still) {
        time = 6;
        b.value = goal;
        road.at = 3;
      } else {
        time += delta;
        // the work goes at its own pace, however fast the name is typed, and comes down faster than it went up
        const most = delta * (goal > b.value ? 0.42 : 0.9);
        b.value += Math.max(-most, Math.min(most, (goal - b.value) * Math.min(1, delta * 7)));
        if (Math.abs(goal - b.value) < 0.002) b.value = goal;
        road.speed += ((b.value >= WORK.cars ? 1 : 0) - road.speed) * Math.min(1, delta * 1.2);
        road.at += road.speed * delta;
        const ease = 1 - Math.exp(-delta * 3.2);
        sway.x += (sway.tx + Math.sin(time * 0.13) * 0.35 - sway.x) * ease;
        sway.y += (sway.ty + Math.sin(time * 0.1 + 1) * 0.3 - sway.y) * ease;
      }
      shared.t.value = time;
      place();
      look();
      renderer.setRenderTarget(drawn);
      renderer.clear();
      renderer.render(scene, camera);
      for (const s of steps) {
        quad.material = s.by;
        renderer.setRenderTarget(s.to);
        renderer.render(quad, flat);
      }
    },
    dispose: () => {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
      for (const s of steps) s.by.dispose();
      quad.geometry.dispose();
      for (const t of [drawn, slope, soft, paint]) t.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
