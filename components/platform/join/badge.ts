// The crew badge in 3D: a black card on a woven strap that hangs from the top of the window. After Vercel's Ship badge
// (vercel.com/blog/building-an-interactive-3d-event-badge-with-react-three-fiber), on plain three with its own small
// physics instead of a physics engine: the strap is a chain of points held at their lengths (Verlet), the card is a heavy
// point hung below its clip, and its turn is a spring that always brings a face back to you, as theirs does.
//
// The light is a small studio written into the shaders (ROOM below): a few lit panels in the dark, which the lacquer, the
// bevel and the metal all mirror. Three's own environment map is too coarse for this. A flat card sees only some eight
// degrees of it, which is how a black card turned into a grey smear.
//
// It answers what is typed: the heat lights up with the name, the back carries the email, it shakes at a mistake
// and spins when the pass is done. It can be grabbed, swung and thrown; a tap turns it over.
import type * as Three from "three";
import { PASS, passStyles, sceneStyles, type PassStyle } from "@/lib/crew/pass";
import { wordmark } from "@/lib/mark/wordmark";
import { backInk, backMark } from "./cards/back";
import { backMicro } from "./cards/micro";
import { drawWords, family, FRONT, makeArt, readyWords, stillOf } from "./cards/front";
import type { Art } from "./cards/gl";
import { lifeOf, type PassDetails } from "./pass";

/** `issued` is the day the card was given, as an ISO date: it is printed on the back. */
export type BadgeFace = PassDetails & { email: string; back: string[]; issued: string };
export type Badge = {
  show: (face: BadgeFace) => void;
  /** which side faces out */
  turn: (back: boolean) => void;
  /** a push from typing, a shake of the head, or a full spin */
  react: (to: "key" | "no" | "done") => void;
  destroy: () => void;
};

/* Sizes are in card units: the card is 1.98 wide, so 0.023 is a millimetre. */
const CARD = { w: 1.98, h: (1.98 * PASS.height) / PASS.width, d: 0.07, bevel: 0.022 };
const unit = CARD.w / PASS.width;
const SLOT = { x: 25 * unit, top: 14 * unit, bottom: 26 * unit };
const STRAP = { half: 0.16, thick: 0.011, bow: 0.02, fold: 0.031, tab: 0.17, word: 0.58, wordAt: 0.215, every: 0.95 };
const WIRE = 0.0235; // the hook
const HOOK = { top: -0.25, bottom: -0.52, half: 0.083, turn: 0.95 }; // down from the bar the strap is folded over
const TOP = HOOK.bottom + WIRE + SLOT.top; // the card's top edge, so that the slot rests on the hook
const EYE = 13;
const REST = -0.17; // it hangs a little turned, so its thickness shows
const LINKS = 11;
const STEP = 1 / 120;
const GRAVITY = -34;
const TEX = 4; // texture pixels per card unit

/* ---- the light ---- */

/** A lit panel: its middle, half its width and half its height as vectors, its power, how soft its edge is, how far it fades towards -width, and how much of it a flat face sees. */
type Panel = { at: V3; x: V3; y: V3; power: number; soft: number; fade: number; flat?: number };
type V3 = [number, number, number];
// around the card's middle; the camera is at z 13
const panels: Panel[] = [
  // the big one the lacquer mirrors: a faint sheen over one corner, soft at its edge, that leaves the rest black
  { at: [-0.83, 1.88, 8], x: [-1.37, -1.01, 0], y: [3.55, -4.84, 0], power: 0.1, soft: 0.16, fade: 1 },
  // a thin, soft one, out of the way until the card turns, when it runs over the face
  { at: [-6.6, -2.4, 8], x: [-0.08, -0.06, 0], y: [3.55, -4.84, 0], power: 0.7, soft: 1, fade: 0 },
  // left, above and right, for the bevel: each lights a part of its edge and dies away along it. They are strong enough
  // to wash the whole print out when the card turns into one, so the face hardly sees them
  { at: [-7, 4.2, 0.6], x: [0, 0, 1.6], y: [0, 1.5, 0], power: 34, soft: 0.9, fade: 0, flat: 0.012 },
  { at: [-3.6, 7, 0.8], x: [1.7, 0, 0], y: [0, 0, 1.3], power: 26, soft: 0.9, fade: 0, flat: 0.012 },
  { at: [7, -3.8, 0.4], x: [0, 0, 1], y: [0, 1.4, 0], power: 9, soft: 0.9, fade: 0, flat: 0.012 },
  // behind it to the right, for the side you can see
  { at: [2.6, 1.6, -5], x: [2.2, 0, 0], y: [0, 2.6, 0], power: 0.5, soft: 0.7, fade: 0 },
  // in front, for the metal
  { at: [3.4, 3.2, 7], x: [0.8, 0, 0.5], y: [0, 2.6, 0], power: 3.4, soft: 0.1, fade: 0, flat: 0.12 },
  { at: [-3.6, -4, 5], x: [2, 0, 0], y: [0, 0.5, 0.4], power: 0.7, soft: 0.3, fade: 0 },
];
const ROOM = /* glsl */ `
  uniform vec3 uAt[${panels.length}], uX[${panels.length}], uY[${panels.length}];
  uniform vec4 uLit[${panels.length}];
  float inside(float a, float w) {
    vec2 k = clamp(vec2(1. - a, 1. + a) / w, -1., 1.);
    k *= 1.5 - .5 * k * k;
    return .5 * (k.x + k.y);
  }
  // what is seen from p looking along d, blurred by \`rough\`; \`flatly\` is 1 for a face, 0 for an edge or metal
  float room(vec3 p, vec3 d, float rough, float flatly) {
    float sum = 0.;
    // a pixel on the bevel takes in a wide arc, but only across the edge, never along it
    vec3 dx = dFdx(d), dy = dFdy(d);
    for (int i = 0; i < ${panels.length}; i++) {
      vec3 n = cross(uX[i], uY[i]);
      float t = dot(uAt[i] - p, n) / dot(d, n);
      if (t <= 0.) continue;
      vec3 h = p + d * t - uAt[i];
      vec2 size = vec2(length(uX[i]), length(uY[i]));
      vec2 q = vec2(dot(h, uX[i]), dot(h, uY[i])) / (size * size);
      vec3 x = uX[i] / size.x, y = uY[i] / size.y;
      vec2 blur = rough + .7 * vec2(abs(dot(dx, x)) + abs(dot(dy, x)), abs(dot(dx, y)) + abs(dot(dy, y)));
      vec2 w = uLit[i].y + blur * t / size;
      float fade = mix(1., smoothstep(-1.1, 1., q.x), uLit[i].z);
      sum += uLit[i].x * mix(1., uLit[i].w, flatly) * inside(q.x, w.x) * inside(q.y, w.y) * fade * fade;
    }
    return sum;
  }
  // the eye is taken to be straight in front of the badge wherever it hangs on the page, so the light falls the same way
  vec3 looking(vec3 p) { return normalize(p - vec3(0., 0., ${EYE.toFixed(1)})); }
`;
// eight bits are too few for a slow fade in near black, so the last one is dithered
const OUT = /* glsl */ `
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
`;
const VERTEX = /* glsl */ `
  uniform vec3 uMiddle;
  uniform float uScale;
  // centroid: at the very edge of the card a plain varying runs past it, and the rim breaks into steps
  centroid varying vec3 vAt, vN, vX, vLocal;
  varying vec2 vUv;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.);
    vAt = (w.xyz - uMiddle) / uScale;
    vN = normalize(mat3(modelMatrix) * normal);
    vX = normalize(mat3(modelMatrix) * vec3(1., 0., 0.));
    vLocal = position;
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const GROUND = (parseInt(PASS.ground.slice(1, 3), 16) / 255).toFixed(4);
/** Cards whose back wordmark is a window onto the front's picture: how far down the front it looks, and the colour that stands in
 * where the picture is too dark to read a letter in. */
const WINDOW: Partial<Record<PassStyle, { down: number; low: readonly [number, number, number] }>> = {
  adam: { down: 172, low: [0.33, 0.3, 0.86] }, // the hands
  sf: { down: 106, low: [0.16, 0.47, 0.9] }, // the tower, the road and the fog
};
/** The window is only ever in the wordmark: below this the back's own colours are printed as they are. */
const SILL = (1 - 130 / PASS.height).toFixed(4);
const LACQUER = /* glsl */ `
  uniform sampler2D uArt, uWords; // the picture, and the print over it with its alpha multiplied in
  uniform float uBack;
  uniform float uCut; // how far down the picture a back's wordmark looks (WINDOW), or less than 0 where it is only print
  uniform vec3 uLow;
  uniform vec4 uLeg;
  centroid varying vec3 vAt, vN, vX, vLocal;
  varying vec2 vUv;
  ${ROOM}
  void main() {
    vec3 n = normalize(vN);
    // 0 on the face, 1 round the side, where the print stops and the black core begins
    float side = 1. - smoothstep(.72, .97, normalize(vLocalN()).z);
    vec4 ink = texture2D(uWords, vUv);
    vec3 print = texture2D(uArt, vUv).rgb * (1. - ink.a) + ink.rgb;
    // the back is black. A wordmark printed there in red is cut out of it, and shows the front's picture behind
    vec3 seen = texture2D(uArt, vec2(vUv.x, vUv.y - max(uCut, 0.))).rgb;
    seen = mix(uLow, seen, smoothstep(.34, .6, max(seen.r, max(seen.g, seen.b))));
    vec3 cut = seen * (ink.r - ink.g);
    float open = step(0., uCut) * step(${SILL}, vUv.y);
    print = mix(print, vec3(${GROUND}) * (1. - ink.a) + mix(ink.rgb, ink.ggg + cut, open), uBack);
    print = mix(print / 12.92, pow((print + .055) / 1.055, vec3(2.4)), step(.04045, print));
    vec3 look = looking(vAt);
    float facing = clamp(-dot(look, n), 0., 1.);
    float mirror = .04 + .96 * pow(1. - facing, 5.);
    float shine = room(vAt, reflect(look, n), .0015, 1. - side) * mirror;
    // turned right into a lamp the face still lets the print through
    shine = mix(shine / (1. + 5. * shine), shine, side);
    // the hook leaves a soft shade on what is under it
    vec2 leg = uLeg.zw - uLeg.xy;
    float near = length(vLocal.xy - uLeg.xy - leg * clamp(dot(vLocal.xy - uLeg.xy, leg) / dot(leg, leg), 0., 1.));
    float shade = mix(.45, 1., smoothstep(.015, .11, near));
    gl_FragColor = vec4(mix(print, vec3(.0035), side) * (1. - mirror) / .96 * shade + shine, 1.);
    ${OUT}
  }
`;
const METAL = /* glsl */ `
  uniform float uRough;
  centroid varying vec3 vAt, vN;
  ${ROOM}
  void main() {
    vec3 n = normalize(vN);
    vec3 look = looking(vAt);
    vec3 r = reflect(look, n);
    float light = .72 * room(vAt, r, uRough, 0.) + .28 * room(vAt, r, .4, 0.);
    // the dark floor and the slightly less dark ceiling
    light += mix(.012, .075, smoothstep(-.6, .9, r.y));
    vec3 tint = mix(vec3(.74, .75, .77), vec3(1.), pow(1. - clamp(-dot(look, n), 0., 1.), 5.));
    light = light / (1. + .28 * light);
    gl_FragColor = vec4(tint * light, 1.);
    ${OUT}
  }
`;
const WEBBING = /* glsl */ `
  uniform sampler2D uWeave, uWord;
  centroid varying vec3 vAt, vN;
  varying vec3 vAlong;
  varying vec2 vUv; // across, and up from the fold; below zero it has gone round the bar
  // a row of tight stitches straight across, at height y
  vec3 tack(vec2 p, float y) {
    float d = (p.y - y) / .0125;
    float s = p.x / .0085 + d * .35;
    float on = smoothstep(1., .8, abs(d)) * smoothstep(${(STRAP.half - 0.018).toFixed(3)}, ${(STRAP.half - 0.022).toFixed(3)}, abs(p.x));
    return vec3((fract(s) - .5) * 1.5, d * .7, on);
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 y = normalize(vAlong - n * dot(vAlong, n));
    vec3 x = cross(y, n);
    vec4 weave = texture2D(uWeave, vUv / vec2(.1138, .0569));
    vec3 m = weave.xyz * 2. - 1.;
    // the word is woven in, so its edge follows the threads
    vec2 run = vec2(vUv.y - ${STRAP.wordAt.toFixed(3)}, vUv.x) / vec2(${STRAP.word.toFixed(3)}, ${(-STRAP.word / 2).toFixed(4)}) + vec2(0., .5);
    vec2 rx = dFdx(run), ry = dFdy(run);
    vec2 at = vec2(mod(run.x, ${(STRAP.every / STRAP.word).toFixed(4)}), run.y);
    float word = vUv.y > 0. && at.x < 1. ? textureGrad(uWord, at, rx, ry).r : 0.;
    vec3 a = tack(vUv, .05), b = tack(vUv, ${(STRAP.tab - 0.014).toFixed(3)});
    vec3 t = a.z > b.z ? a : b;
    t.z *= step(0., vUv.y);
    m = normalize(mix(vec3(m.xy * 1.15, m.z), vec3(t.xy, .8), t.z));
    vec3 bent = normalize(x * m.x + y * m.y + n * m.z);
    vec3 look = looking(vAt);
    vec3 key = normalize(vec3(-.55, .5, .75)), rim = normalize(vec3(.9, .15, .35));
    float lit = 1.15 * max(dot(bent, key), 0.) + .35 * max(dot(bent, rim), 0.) + .16 * max(dot(bent, vec3(0., -.6, .8)), 0.) + .03;
    float glint = pow(max(dot(bent, normalize(key - look)), 0.), 22.) + .6 * pow(max(dot(bent, normalize(rim - look)), 0.), 14.);
    float yarn = mix(mix(.019, .92, word), .1, t.z);
    float deep = mix(mix(mix(.35, .72, word), 1., weave.a), 1., t.z);
    // darker where it goes into the loop
    deep *= mix(.45, 1., smoothstep(-.075, -.01, vUv.y));
    gl_FragColor = vec4(vec3((yarn * lit + glint * mix(.045, .06, word)) * deep), 1.);
    ${OUT}
  }
`;
export async function startBadge(canvas: HTMLCanvasElement, slot: HTMLElement, first: PassStyle): Promise<Badge | null> {
  const [THREE] = await Promise.all([import("three"), readyWords()]);
  let renderer: Three.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.1, 60);
  const vec = (v: V3) => new THREE.Vector3(...v);

  /* ---- the front's picture, drawn into a texture of this renderer's own ---- */
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sheet = (width: number, height: number) => new THREE.WebGLRenderTarget(width, height, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 16, depthBuffer: false });
  const large = sheet(FRONT.width, FRONT.height); // the Black card's: its light only moves when something does, and it is all fine edges
  const living = sheet(FRONT.width / 2, FRONT.height / 2); // the others', every frame, sized in layout()
  const plain = new THREE.Texture(); // a still, if a picture can't be made
  let alive = true;
  /** Three keeps its own account of the context, which raw calls put out of date. */
  const after = () => {
    if (!alive) return;
    renderer.resetState();
    renderer.setRenderTarget(null);
  };
  const expose = (into: Three.WebGLRenderTarget, picture: Art, m: Parameters<Art["draw"]>[0]) => {
    renderer.setRenderTarget(into);
    for (const off of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST]) gl.disable(off);
    gl.bindVertexArray(null);
    gl.viewport(0, 0, into.width, into.height);
    const more = picture.draw(m, into.width, into.height);
    const { __webglTexture: t } = renderer.properties.get(into.texture) as { __webglTexture: WebGLTexture };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.generateMipmap(gl.TEXTURE_2D);
    after();
    return more;
  };
  const arts = new Map<PassStyle, Promise<Art | null>>();
  /** A card's picture, made once. It is drawn once out of sight too, so the driver has finished with it before it is needed. */
  const ready = (style: PassStyle) => {
    const made = arts.get(style) ?? makeArt(gl, style, after).then((a) => {
      if (!alive) a?.dispose();
      else if (a) expose(trial, a, { fill: 1, time: 0, tilt: 0, still: true });
      return a;
    });
    arts.set(style, made);
    return made;
  };
  const trial = sheet(8, 8);

  const middle = { value: new THREE.Vector3() };
  const size = { value: 1 };
  const light = {
    uMiddle: middle,
    uScale: size,
    uAt: { value: panels.map((p) => vec(p.at)) },
    uX: { value: panels.map((p) => vec(p.x)) },
    uY: { value: panels.map((p) => vec(p.y)) },
    uLit: { value: panels.map((p) => new THREE.Vector4(p.power, p.soft, p.fade, p.flat ?? 1)) },
  };
  /* ---- the card: one half, front plate, rounded edge and half its thickness, used twice ---- */
  const face = () => {
    const c = document.createElement("canvas");
    c.width = FRONT.width;
    c.height = FRONT.height;
    const t = new THREE.CanvasTexture(c);
    t.premultiplyAlpha = true;
    t.anisotropy = 16;
    return { ctx: c.getContext("2d"), t };
  };
  const [front, back] = [face(), face()];
  /** Points round a rounded rectangle with the way out at each: [x, y, nx, ny]. */
  const round = (cx: number, cy: number, w: number, h: number, r: number, per: number) =>
    [0, 1, 2, 3].flatMap((q) =>
      Array.from({ length: per + 1 }, (_, i): [number, number, number, number] => {
        const a = ((q + i / per) * Math.PI) / 2;
        const [sx, sy] = [q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1];
        return [cx + sx * (w - r) + r * Math.cos(a), cy + sy * (h - r) + r * Math.sin(a), Math.cos(a), Math.sin(a)];
      }),
    );
  const half = new THREE.BufferGeometry();
  {
    const [at, normal, uv, index]: [number[], number[], number[], number[]] = [[], [], [], []];
    const add = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      at.push(x, y, z);
      normal.push(nx, ny, nz);
      uv.push(x / CARD.w + 0.5, y / CARD.h + 0.5);
      return at.length / 3 - 1;
    };
    const [b, deep, turns] = [CARD.bevel, CARD.d / 2, 10];
    const slotHigh = (SLOT.bottom - SLOT.top) / 2;
    const outer = round(0, 0, CARD.w / 2, CARD.h / 2, 18 * unit, 28);
    // the slot is the same thing inside out
    const inner = round(0, CARD.h / 2 - (SLOT.top + SLOT.bottom) / 2, SLOT.x, slotHigh, slotHigh, 14).map(([x, y, nx, ny]): [number, number, number, number] => [x, y, -nx, -ny]);
    const plate = new THREE.Shape(outer.map(([x, y, nx, ny]) => new THREE.Vector2(x - nx * b, y - ny * b)));
    plate.holes.push(new THREE.Path(inner.map(([x, y, nx, ny]) => new THREE.Vector2(x - nx * b, y - ny * b))));
    const sheet = new THREE.ShapeGeometry(plate);
    const p = sheet.getAttribute("position");
    for (let i = 0; i < p.count; i++) add(p.getX(i), p.getY(i), deep, 0, 0, 1);
    index.push(...(sheet.getIndex()?.array ?? []));
    sheet.dispose();
    for (const [ring, out] of [[outer, 1], [inner, -1]] as const) {
      const start = at.length / 3;
      for (const [x, y, nx, ny] of ring) {
        for (let k = 0; k <= turns; k++) {
          const a = ((k / turns) * Math.PI) / 2;
          const inset = b * (1 - Math.sin(a));
          add(x - nx * inset, y - ny * inset, deep - b * (1 - Math.cos(a)), nx * Math.sin(a), ny * Math.sin(a), Math.cos(a));
        }
        add(x, y, 0, nx, ny, 0);
      }
      const row = turns + 2;
      for (let i = 0; i < ring.length; i++)
        for (let k = 0; k < row - 1; k++) {
          const [p0, p1] = [start + i * row + k, start + ((i + 1) % ring.length) * row + k];
          index.push(...(out > 0 ? [p0, p0 + 1, p1, p1, p0 + 1, p1 + 1] : [p0, p1, p0 + 1, p1, p1 + 1, p0 + 1]));
        }
    }
    half.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    half.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    half.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    half.setIndex(index);
  }
  const middleY = TOP - CARD.h / 2; // the card's middle, below the bar
  const [legX, legTop] = [HOOK.half * Math.sin(HOOK.turn), CARD.h / 2 + 0.02];
  const art = { value: null as Three.Texture | null }; // the picture on the front
  const lacquer = (words: Three.Texture, mirrored: boolean) => {
    const s = mirrored ? 1 : -1;
    return new THREE.ShaderMaterial({
      uniforms: {
        ...light,
        uArt: art,
        uWords: { value: words },
        uBack: { value: mirrored ? 1 : 0 },
        uCut: { value: -1 },
        uLow: { value: new THREE.Vector3() },
        uLeg: { value: new THREE.Vector4(s * legX, legTop, s * legX * 0.55, CARD.h / 2 - SLOT.top - 0.01) },
      },
      vertexShader: VERTEX.replace("varying vec2 vUv;", "varying vec2 vUv;\ncentroid varying float vOut;").replace("vUv = uv;", "vUv = uv;\nvOut = normal.z;"),
      fragmentShader: LACQUER.replace("normalize(vLocalN()).z", "vOut").replace("varying vec2 vUv;", "varying vec2 vUv;\ncentroid varying float vOut;"),
    });
  };
  const frontMesh = new THREE.Mesh(half, lacquer(front.t, false));
  const backMesh = new THREE.Mesh(half, lacquer(back.t, true));
  backMesh.rotation.y = Math.PI;
  const card = new THREE.Group();
  card.add(frontMesh, backMesh);
  card.position.y = middleY;

  /* ---- the clip: a loop the strap is folded over, a swivel, and a hook with a sprung gate through the slot ---- */
  const metal = (rough: number) => new THREE.ShaderMaterial({ uniforms: { ...light, uRough: { value: rough } }, vertexShader: VERTEX, fragmentShader: METAL });
  const [polished, satin] = [metal(0.03), metal(0.12)];
  /** A wire along a flat closed path, as thick at each place as `thick` says. */
  const wire = (path: Three.Vector2[], thick: (t: number, p: Three.Vector2) => number, flatten = 1) => {
    const [at, index]: [number[], number[]] = [[], []];
    const [n, m] = [path.length, 20];
    path.forEach((p, i) => {
      const [a, b] = [path[(i + n - 1) % n]!, path[(i + 1) % n]!];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const [nx, ny] = [(b.y - a.y) / l, -(b.x - a.x) / l];
      const r = thick(i / n, p);
      for (let j = 0; j < m; j++) {
        const q = (j / m) * Math.PI * 2;
        at.push(p.x + nx * Math.cos(q) * r, p.y + ny * Math.cos(q) * r, Math.sin(q) * r * flatten);
        const [i1, j1] = [((i + 1) % n) * m, (j + 1) % m];
        index.push(i * m + j, i1 + j, i * m + j1, i1 + j, i1 + j1, i * m + j1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  /** Turned on a lathe from [radius, y] corners, each one eased. */
  const turnedOn = (corners: [number, number][]) => {
    const profile = new THREE.Path();
    const ease = 0.007;
    corners.forEach(([x, y], i) => {
      const [a, b] = [corners[i - 1], corners[i + 1]];
      if (!a || !b) return void (a ? profile.lineTo(x, y) : profile.moveTo(x, y));
      const near = (to: [number, number]): [number, number] => {
        const l = Math.hypot(to[0] - x, to[1] - y);
        const k = Math.min(ease, l / 2) / l;
        return [x + (to[0] - x) * k, y + (to[1] - y) * k];
      };
      profile.lineTo(...near(a)).quadraticCurveTo(x, y, ...near(b));
    });
    return new THREE.LatheGeometry(profile.getPoints(6), 48);
  };
  const loopPath = (() => {
    const [x, r, low] = [STRAP.half + 0.036, 0.034, -0.105];
    const s = new THREE.Path();
    s.moveTo(-x + r, 0).lineTo(x - r, 0).quadraticCurveTo(x, 0, x, -r);
    s.bezierCurveTo(x, -0.075, 0.12, low, 0.05, low).lineTo(-0.05, low).bezierCurveTo(-0.12, low, -x, -0.075, -x, -r).quadraticCurveTo(-x, 0, -x + r, 0);
    return s.getSpacedPoints(220).slice(0, -1);
  })();
  const fitting = new THREE.Group(); // stays with the strap
  fitting.add(
    new THREE.Mesh(wire(loopPath, () => 0.0205), polished),
    new THREE.Mesh(turnedOn([[0, -0.1], [0.046, -0.1], [0.052, -0.108], [0.052, -0.146], [0.044, -0.153], [0.022, -0.155], [0.022, -0.175], [0, -0.175]]), satin),
  );
  const hookPath = (() => {
    const [w, r] = [HOOK.half, HOOK.half];
    const s = new THREE.Path();
    s.moveTo(0, HOOK.top).absarc(0, HOOK.top - r, w, Math.PI / 2, Math.PI, false);
    s.lineTo(-w, HOOK.bottom + r).absarc(0, HOOK.bottom + r, w, Math.PI, Math.PI * 2, false);
    s.lineTo(w, HOOK.top - r).absarc(0, HOOK.top - r, w, 0, Math.PI / 2, false);
    return s.getSpacedPoints(520).slice(0, -1);
  })();
  const [gateTop, gateLow] = [HOOK.top - HOOK.half * 0.75, HOOK.bottom + HOOK.half * 1.05];
  const notch = (y: number, at: number) => 0.006 * Math.exp(-(((y - at) / 0.0026) ** 2));
  const hook = new THREE.Group();
  hook.add(new THREE.Mesh(wire(hookPath, (_, p) => (p.x > 0 ? WIRE - notch(p.y, gateTop) - notch(p.y, gateLow) : WIRE)), polished));
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.03, 8, 20), satin);
  thumb.position.set(HOOK.half + WIRE + 0.004, gateTop - 0.045, 0);
  hook.add(thumb);
  hook.rotation.y = HOOK.turn;
  const swivel = new THREE.Mesh(turnedOn([[0, -0.165], [0.044, -0.165], [0.05, -0.172], [0.05, -0.204], [0.036, -0.226], [0.031, -0.262], [0, -0.262]]), satin);
  const body = new THREE.Group(); // turns
  body.add(card, hook, swivel);
  scene.add(fitting, body);

  /* ---- the strap: black webbing in a herringbone, BLANK woven into it in white ---- */
  const weave = (() => {
    const [ends, picks, px] = [16, 8, 24];
    const [w, h] = [ends * px, picks * px];
    const height = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [i, j] = [Math.floor(x / px), Math.floor(y / px)];
        const [fx, fy] = [(x + 0.5) / px - i - 0.5, (y + 0.5) / px - j - 0.5];
        const step = (((i < ends / 2 ? i : ends - 1 - i) + j) % 4 + 4) % 4;
        const over = step < 2;
        // how far along the two threads it stays on top for, from its middle
        const along = over ? (step === 0 ? fy - 0.5 : fy + 0.5) : fx * 1.2;
        const wide = over ? fx : fy;
        height[y * w + x] = Math.sqrt(Math.max(0, 1 - (wide * 1.9) ** 2)) * (over ? 1 - 0.3 * along * along : 0.72 - 0.5 * along * along);
      }
    const data = new Uint8Array(w * h * 4);
    const get = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)] ?? 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [dx, dy] = [(get(x - 1, y) - get(x + 1, y)) * 4, (get(x, y - 1) - get(x, y + 1)) * 4];
        const l = Math.hypot(dx, dy, 1);
        data.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, 127 / l + 128, get(x, y) * 255], (y * w + x) * 4);
      }
    const t = new THREE.DataTexture(data, w, h);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  })();
  const word = (() => {
    const c = document.createElement("canvas");
    [c.width, c.height] = [1024, 512];
    const g = c.getContext("2d");
    if (g) {
      g.fillRect(0, 0, 1024, 512);
      // black all round it, or its smaller mipmaps smear white over the whole strap
      g.translate(32, 144);
      g.scale(960 / wordmark.width, 960 / wordmark.width);
      g.fillStyle = "#fff";
      g.fill(new Path2D(wordmark.path), "evenodd");
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return t;
  })();
  const [DOWN, FOLD, UP, ROUND] = [110, 12, 16, 24]; // rows down to the bar, round it and back up behind, and points round the strap
  const ROWS = DOWN + 1 + FOLD + UP;
  // its cross section, flat with rounded edges: across, out, and which way each point faces
  const section = Array.from({ length: ROUND }, (_, j) => {
    const a = ((j + 0.5) / ROUND) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const x = Math.sign(c) * Math.abs(c) ** 0.55;
    const z = Math.sign(s) * (1 - x ** 8) ** 0.5;
    const [nx, nz] = [Math.abs(x) > 0.93 ? x * (1 - Math.abs(z)) * 1.4 : 0, z];
    const bent = nx + (2 * STRAP.bow * x * Math.sign(z)) / STRAP.half;
    const l = Math.hypot(bent, nz) || 1;
    return { x: x * STRAP.half, z: z * STRAP.thick + STRAP.bow * (1 - x * x), nx: bent / l, nz: nz / l };
  });
  const strapGeo = new THREE.BufferGeometry();
  const buffer = (items: number) => new THREE.BufferAttribute(new Float32Array(ROWS * ROUND * items), items).setUsage(THREE.DynamicDrawUsage);
  const [strapAt, strapN, strapT, strapUv] = [buffer(3), buffer(3), buffer(3), buffer(2)];
  strapGeo.setAttribute("position", strapAt);
  strapGeo.setAttribute("normal", strapN);
  strapGeo.setAttribute("along", strapT);
  strapGeo.setAttribute("uv", strapUv);
  strapGeo.setIndex(
    Array.from({ length: (ROWS - 1) * ROUND }, (_, k) => {
      const [i, j] = [Math.floor(k / ROUND) * ROUND, k % ROUND];
      const j1 = (j + 1) % ROUND;
      return [i + j, i + ROUND + j, i + j1, i + j1, i + ROUND + j, i + ROUND + j1];
    }).flat(),
  );
  const strap = new THREE.Mesh(
    strapGeo,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uMiddle: middle, uScale: size, uWeave: { value: weave }, uWord: { value: word } },
      vertexShader: VERTEX.replace("varying vec2 vUv;", "varying vec2 vUv;\nattribute vec3 along;\nvarying vec3 vAlong;").replace("vUv = uv;", "vUv = uv;\nvAlong = along;"),
      fragmentShader: `vec3 looking(vec3 p) { return normalize(p - vec3(0., 0., ${EYE.toFixed(1)})); }\n${WEBBING}`,
    }),
  );
  strap.frustumCulled = false;
  scene.add(strap);
  /* ---- where things are: points[0] is held above the window, points[LINKS] is the bar, `mass` is the card's weight ---- */
  type P = { at: Three.Vector3; was: Three.Vector3; w: number };
  const point = (w: number): P => ({ at: new THREE.Vector3(), was: new THREE.Vector3(), w });
  const points = Array.from({ length: LINKS + 1 }, (_, i) => point(i === 0 ? 0 : 1));
  const mass = point(0.12);
  const moving = [...points.slice(1), mass];
  const drop = -middleY * 0.85;
  const home = new THREE.Vector3();
  let link = 0.2;
  let scale = 1;
  let placed = false;

  const layout = () => {
    const box = canvas.getBoundingClientRect();
    const s = slot.getBoundingClientRect();
    if (!box.width || !box.height) return;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(box.width, box.height, false);
    camera.aspect = box.width / box.height;
    camera.position.set(0, 0, EYE);
    camera.updateProjectionMatrix();
    const px = (2 * EYE * Math.tan((25 * Math.PI) / 360)) / box.height; // world units in a pixel, at the card
    scale = Math.min((s.width * px) / CARD.w, (s.height * px) / CARD.h);
    const x = (s.left + s.width / 2 - box.left - box.width / 2) * px;
    const y = (box.height / 2 - (s.top - box.top + s.height / 2)) * px;
    const top = (box.height / 2) * px + 0.6;
    home.set(x, top, 0);
    middle.value.set(x, y, 0);
    size.value = scale;
    // the living pictures are drawn a little larger than they are seen, which is all the sharpness there is to have
    const wide = Math.min(FRONT.width, Math.ceil(((CARD.w * scale) / px) * renderer.getPixelRatio() * 1.2));
    if (Math.abs(living.width - wide) > 8) {
      living.setSize(wide, Math.round((wide * PASS.height) / PASS.width));
      wants = true;
    }
    // as long as it takes for the card to hang in the middle of its slot
    link = Math.max(0.05, (top - (y - middleY * scale)) / LINKS);
    if (!placed) {
      // it starts gathered above the window and to one side, and falls in
      placed = true;
      points.forEach((p, i) => p.at.set(x + i * link * 0.42, top + i * link * 0.5, -i * 0.05));
      mass.at.copy(points[LINKS]!.at).add(new THREE.Vector3(drop * scale * 0.5, 0.8, -0.3));
      for (const p of [...points, mass]) p.was.copy(p.at);
    }
  };

  /* ---- turning ---- */
  let yaw = 1.6;
  let spin = 0;
  let side = 0; // half turns; odd shows the back
  let shake = 0;
  /* ---- a hand on it ---- */
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const cursor = new THREE.Vector2();
  const spot = new THREE.Vector3();
  let hand: { id: number; dx: number; dy: number; x: number; y: number; moved: boolean; twist: number } | null = null;
  const aim = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    cursor.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
    ray.setFromCamera(cursor, camera);
    return ray.ray.intersectPlane(plane, spot);
  };
  const over = () => ray.intersectObjects([frontMesh, backMesh], false).length > 0;
  const down = (e: PointerEvent) => {
    if (!aim(e) || !over()) return;
    canvas.setPointerCapture(e.pointerId);
    hand = { id: e.pointerId, dx: mass.at.x - spot.x, dy: mass.at.y - spot.y, x: e.clientX, y: e.clientY, moved: false, twist: spot.x - mass.at.x };
    canvas.style.cursor = "grabbing";
  };
  // a card whose picture is a scene looks where the pointer is on its face
  const seek = (at: { x: number; y: number } | null) => picture?.point?.(at);
  const move = (e: PointerEvent) => {
    if (!aim(e)) return;
    const face = ray.intersectObject(frontMesh, false)[0]?.uv;
    seek(face ? { x: face.x * 2 - 1, y: face.y * 2 - 1 } : null);
    if (!hand) {
      canvas.style.cursor = over() ? "grab" : "";
      return;
    }
    if (Math.hypot(e.clientX - hand.x, e.clientY - hand.y) > 5) hand.moved = true;
  };
  const up = (e: PointerEvent) => {
    if (!hand || hand.id !== e.pointerId) return;
    if (!hand.moved && e.type === "pointerup") side += 1;
    hand = null;
    canvas.style.cursor = "";
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  const leave = () => seek(null);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  await ready(first); // it falls in with its picture on it

  /* ---- one step of the world ---- */
  const d = new THREE.Vector3();
  const reach = new THREE.Vector3();
  const hold = (a: P, b: P, length: number) => {
    d.copy(b.at).sub(a.at);
    const l = d.length() || 1e-6;
    const pull = (l - length) / l / (a.w + b.w || 1);
    a.at.addScaledVector(d, pull * a.w);
    b.at.addScaledVector(d, -pull * b.w);
  };
  /** Webbing is stiff: two points along it never come nearer than this, so slack hangs in a wide bend and doesn't crumple. */
  const spread = (a: P, b: P, length: number) => {
    if (a.at.distanceToSquared(b.at) < length * length) hold(a, b, length);
  };
  let age = 0;
  const step = () => {
    age += STEP;
    points[0]!.at.copy(home);
    const clip = points[LINKS]!;
    for (const p of moving) {
      d.copy(p.at).sub(p.was).multiplyScalar(p === mass ? 0.9935 : 0.982);
      p.was.copy(p.at);
      p.at.add(d);
      p.at.y += GRAVITY * STEP * STEP;
    }
    if (hand?.moved) {
      // it goes where the hand is, as far as the strap lets it, and comes a little nearer
      reach.set(spot.x + hand.dx, spot.y + hand.dy, 0.7).sub(home);
      const most = link * LINKS + drop * scale;
      if (reach.length() > most) reach.setLength(most + (reach.length() - most) * 0.12);
      mass.at.lerp(reach.add(home), 0.22);
      // a held card keeps its top towards where it hangs from, so lifting it leaves the strap slack and doesn't tip it over
      reach.copy(home).sub(mass.at).setLength(drop * scale).add(mass.at);
      clip.at.lerp(reach, 0.12);
    }
    for (let k = 0; k < 14; k++) {
      for (let i = 0; i < LINKS; i++) hold(points[i]!, points[i + 1]!, link);
      hold(clip, mass, drop * scale);
      for (let i = 0; i < LINKS - 1; i++) spread(points[i]!, points[i + 2]!, link * 1.86);
      for (let i = 0; i < LINKS - 3; i++) spread(points[i]!, points[i + 4]!, link * 3.1);
      spread(points[LINKS - 2]!, mass, drop * scale + link * 1.7);
    }
    // moving sideways turns it; the spring brings the chosen face back round, and the air keeps it from ever being quite still
    const vx = (mass.at.x - mass.was.x) / STEP;
    const air = Math.sin(age * 0.9) * 0.02 + Math.sin(age * 0.37 + 1) * 0.015;
    const goal = side * Math.PI + (hand?.moved ? Math.max(-0.7, Math.min(0.7, hand.twist * 0.7)) : REST + air);
    spin += ((goal - yaw) * 34 - spin * 5.2 + vx * 1.5) * STEP;
    yaw += spin * STEP;
    shake *= 0.994;
  };
  /* ---- drawing it ---- */
  const curve = new THREE.CatmullRomCurve3(points.map((p) => p.at.clone()), false, "chordal");
  const [across, along, out, at, base] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const [outward, onward, carried] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const rest = new THREE.Vector3(0, -1, 0);
  const lean = new THREE.Quaternion();
  const turned = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const render = (ms: number) => {
    const clip = points[LINKS]!;
    lean.setFromUnitVectors(rest, d.copy(mass.at).sub(clip.at).normalize());
    // the swivel lets the card turn under the strap, which only follows it part of the way
    const follow = 0.2 + Math.sin(yaw - REST) * 0.3;
    for (const [part, angle] of [[body, yaw + Math.sin(ms / 34) * shake], [fitting, follow]] as const) {
      part.position.copy(clip.at);
      part.quaternion.copy(lean).multiply(turned.setFromAxisAngle(axis, angle));
      part.scale.setScalar(scale);
    }
    points.forEach((p, i) => curve.points[i]!.copy(p.at));
    const long = (link * LINKS) / scale;
    const { fold, thick, tab } = STRAP;
    /** The strap's line, `s` up from the bar: `base`, and its three directions there. Called from the bar upwards. */
    const place = (s: number) => {
      const t = Math.max(0, 1 - s / long);
      curve.getPoint(t, base);
      curve.getTangent(t, along);
      // it lies along the bar where it starts, and is carried up from there without turning about itself
      if (s === 0) carried.set(1, 0, 0).applyQuaternion(lean);
      carried.addScaledVector(along, -carried.dot(along)).normalize();
      across.copy(carried);
      out.crossVectors(along, across).normalize();
      const a = follow * Math.exp(-s * 0.9) + 0.45 * Math.sin(s * 1.6);
      const [c, n] = [Math.cos(a), Math.sin(a)];
      outward.copy(across).multiplyScalar(n).addScaledVector(out, c);
      across.multiplyScalar(c).addScaledVector(out, -n);
      out.copy(outward);
    };
    for (let n = 0; n < ROWS; n++) {
      const i = n <= DOWN ? DOWN - n : n;
      let v: number;
      if (i <= DOWN) {
        // rows are closer together near the bar
        v = long * (1 - i / DOWN) ** 1.6;
        place(v);
        const lift = (fold + (thick - fold) * smooth(0, 0.075, v)) * (1 - smooth(tab, tab + 0.09, v));
        at.copy(base).addScaledVector(out, lift * scale);
        outward.copy(out);
        onward.copy(along);
      } else if (i <= DOWN + FOLD) {
        const a = ((i - DOWN) / (FOLD + 1)) * Math.PI;
        v = -a * fold;
        place(0);
        outward.copy(out).multiplyScalar(Math.cos(a)).addScaledVector(along, Math.sin(a));
        onward.copy(along).multiplyScalar(Math.cos(a)).addScaledVector(out, -Math.sin(a));
        at.copy(base).addScaledVector(outward, fold * scale);
      } else {
        const s = ((i - DOWN - FOLD - 1) / (UP - 1)) * tab;
        v = -Math.PI * fold - s;
        place(s);
        at.copy(base).addScaledVector(out, -(fold + (thick - fold) * smooth(0, 0.075, s)) * scale);
        outward.copy(out).negate();
        onward.copy(along).negate();
      }
      for (let j = 0; j < ROUND; j++) {
        const q = section[j]!;
        const k = i * ROUND + j;
        strapAt.setXYZ(k, at.x + (across.x * q.x + outward.x * q.z) * scale, at.y + (across.y * q.x + outward.y * q.z) * scale, at.z + (across.z * q.x + outward.z * q.z) * scale);
        strapN.setXYZ(k, across.x * q.nx + outward.x * q.nz, across.y * q.nx + outward.y * q.nz, across.z * q.nx + outward.z * q.nz);
        strapT.setXYZ(k, -onward.x, -onward.y, -onward.z);
        strapUv.setXY(k, q.x, v);
      }
    }
    for (const a of [strapAt, strapN, strapT, strapUv]) a.needsUpdate = true;
    renderer.render(scene, camera);
  };

  let frame = 0;
  let last = 0;
  let owed = 0;
  const tick = (ms: number) => {
    if (!alive) return;
    owed += Math.min(0.05, (ms - last) / 1000 || 0);
    last = ms;
    while (owed >= STEP) {
      step();
      owed -= STEP;
    }
    if (placed) {
      paint(ms);
      render(ms);
    }
    frame = requestAnimationFrame(tick);
  };
  /* ---- printing the card ---- */
  const font = (weight: number, size: number) => `${weight} ${size}px ${family()}, sans-serif`;
  let shown: BadgeFace | null = null;
  let picture: Art | null = null;
  let fill = 0;
  let wants = true; // the picture asked to be drawn again
  let drawnAt = { ms: 0, tilt: 0 };
  let paintedAt = 0;
  let clock = 0; // the pictures' own time, in seconds. It stops when the page does, so they carry on from where they were
  // which way is down on the card's face, as the card feels it: the world's gravity less the card's own acceleration, turned
  // into the card's plane. A scene card's letters fall that way, so they slide when it swings and jump when it is shaken
  const felt = { v: new THREE.Vector3(), was: new THREE.Vector3(), a: new THREE.Vector3(), g: new THREE.Vector3(), q: new THREE.Quaternion(), ms: -1 };
  const downOnCard = (ms: number) => {
    const dt = felt.ms < 0 ? 1 / 60 : Math.max(1, ms - felt.ms) / 1000;
    felt.ms = ms;
    felt.v.copy(mass.at).sub(mass.was).divideScalar(STEP);
    felt.a.lerp(felt.g.copy(felt.v).sub(felt.was).divideScalar(dt), 0.35);
    felt.was.copy(felt.v);
    felt.g.set(0, GRAVITY, 0).sub(felt.a).applyQuaternion(felt.q.copy(body.quaternion).invert()).divideScalar(-GRAVITY);
    const most = 3 / Math.max(3, Math.hypot(felt.g.x, felt.g.y));
    return { x: felt.g.x * most, y: felt.g.y * most };
  };
  /** Draw the front's picture again if it has moved. Before the badge itself, each frame, in the same context: nothing is copied. */
  const paint = (ms: number) => {
    clock += Math.min(0.05, Math.max(0, ms - paintedAt) / 1000);
    paintedAt = ms;
    if (!shown || !picture) return;
    const goal = lifeOf(shown);
    const tilt = Math.sin(yaw - REST - side * Math.PI);
    if (!wants && fill === goal && Math.abs(tilt - drawnAt.tilt) < 0.002) return;
    // nobody sees it with its back turned, unless the back shows it too
    if (Math.cos(yaw) < 0 && !WINDOW[shown.style]) return;
    fill += (goal - fill) * (1 - Math.exp(-Math.min(100, ms - drawnAt.ms) / 110));
    if (Math.abs(goal - fill) < 0.004) fill = goal;
    const into = shown.style === "black" ? large : living;
    wants = expose(into, picture, { fill, time: clock, tilt, still: false, down: downOnCard(ms) });
    art.value = into.texture;
    drawnAt = { ms, tilt };
  };
  let job = 0;
  const printed = { front: "", back: "" };
  const print = async (f: BadgeFace) => {
    const mine = ++job;
    const [next] = await Promise.all([ready(f.style), readyWords(f.style)]);
    const still = next ? null : await stillOf(f.style, 1).catch(() => null);
    if (mine !== job || !alive) return;
    const words = { name: f.name, title: f.title ?? "", city: f.city ?? "", unnamed: f.unnamed ?? "Your name" };
    if (shown && shown.name !== f.name) next?.nudge?.();
    if (!shown || shown.style !== f.style) {
      picture = next;
      next?.begin?.();
      if (still) {
        plain.image = still;
        plain.needsUpdate = true;
        art.value = plain;
      }
    }
    shown = f;
    wants = true;
    // a side is printed again only when what it says has changed
    const [front$, back$] = [JSON.stringify([f.style, words]), JSON.stringify([f.style, f.email.trim(), f.back, f.issued])];
    const a = front.ctx;
    if (a && printed.front !== front$) {
      printed.front = front$;
      a.setTransform(1, 0, 0, 1, 0, 0);
      a.clearRect(0, 0, FRONT.width, FRONT.height);
      drawWords(a, f.style, words);
      front.t.needsUpdate = true;
    }
    const b = back.ctx;
    if (b && printed.back !== back$) {
      printed.back = back$;
      b.setTransform(TEX, 0, 0, TEX, 0, 0);
      b.clearRect(0, 0, PASS.width, PASS.height);
      b.globalAlpha = 1;
      const glass = (backMesh.material as Three.ShaderMaterial).uniforms;
      const window_ = WINDOW[f.style];
      glass.uCut!.value = window_ ? window_.down / PASS.height : -1;
      if (window_) (glass.uLow!.value as Three.Vector3).set(...window_.low);
      backMark(b, f.style, TEX);
      backMicro(b, f.style, f.issued);
      b.fillStyle = backInk(f.style);
      b.textAlign = "left";
      const mail = f.email.trim() || "Your email";
      b.globalAlpha = f.email.trim() ? 1 : 0.3;
      const size = Math.min(24, 264 / ([...mail].length * 0.56));
      b.font = font(600, size);
      b.letterSpacing = `${-size * 0.03}px`;
      b.fillText(mail, 18, 352);
      b.globalAlpha = 0.7;
      b.font = font(500, 14.5);
      b.letterSpacing = "0px";
      f.back.forEach((l, i) => b.fillText(l, 18, 405 - (f.back.length - 1 - i) * 20));
      back.t.needsUpdate = true;
    }
  };

  const sized = new ResizeObserver(layout);
  sized.observe(canvas);
  sized.observe(slot);
  layout();
  frame = requestAnimationFrame(tick);
  // the other cards are made ready once this one has settled, one after another, so picking one costs nothing; a scene card
  // is a whole scene to keep running, so it is made only when it is picked
  const later = setTimeout(async () => {
    for (const s of passStyles) if (alive && !sceneStyles.includes(s)) await ready(s);
  }, 1800);

  return {
    show: (f) => void print(f),
    turn: (showBack) => {
      if (Math.abs(side % 2) !== (showBack ? 1 : 0)) side += 1;
    },
    react: (to) => {
      if (to === "key") {
        mass.was.x -= (Math.random() - 0.5) * 0.012;
        mass.was.z += 0.006;
      } else if (to === "no") shake = 0.34;
      else {
        side += side % 2 ? 1 : 2;
        mass.was.y -= 0.05;
      }
    },
    destroy: () => {
      alive = false;
      clearTimeout(later);
      cancelAnimationFrame(frame);
      sized.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        (o.geometry as Three.BufferGeometry).dispose();
        (o.material as Three.Material).dispose();
      });
      for (const made of arts.values()) void made.then((a) => a?.dispose());
      for (const t of [front.t, back.t, weave, word, plain, large, living, trial]) t.dispose();
      renderer.dispose();
    },
  };
}
