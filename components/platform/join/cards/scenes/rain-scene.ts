// The Rain card's picture: our Glyph Rain (the BLANK registry's glyph-rain, a port of basement.studio's lab "Glyph Rain"), run on
// its own canvas at the card's picture size and framed for a card. Extruded BLANK letters fall into a box and pile up, lit by
// one point light and drawn through an 8x8 ordered dither in one orange. matter-js runs the fall in the plane, with each
// letter's collider the 2D convex hull of its vertices.
//
// The card drives it: `count` sets how many letters there are, so the card adds one as each letter of the name is typed (and
// takes the last away on a backspace); `feel` points their gravity where down is on the card as it swings, so the pile slides
// when the badge swings and jumps when it is shaken; `render` steps the fall and draws; `point` tilts the camera and moves the
// light, as the scene's cursor does; `settle` solves the fall at once, for stills.
import gsap from "gsap";
import Matter from "matter-js";
import { BlendFunction, EffectComposer, EffectPass, RenderPass, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { wordmark } from "@/lib/mark/wordmark";

// the source's camera and light (34.svg-rain.js)
const CAMERA = { position: new THREE.Vector3(-11.096288834783838, 3.2768999336644313, 6.823361968481603), rotation: new THREE.Euler(0, -0.83895665434904, 0, "YXZ") };
const LIGHT = new THREE.Vector3(-7.984629070935935, 4.2702468181164335, 5.463079488712904);
/** The card's framing: a much wider lens than the scene's 20 degrees, and the box lowered so the pile lies along the foot. */
const FRAME = { fov: 46, shift: [0, -0.2] as const };
const COLOR = "#ff4300";
/** dither cells per canvas height */
const DITHER = 200;
const GLYPH_SCALE = 0.05;
const LETTER_CONTAINER = 2.1;
const COLUMNS = 8;
const VISIBLE_HEIGHT = 7.5;
const SAFE_RANDOM_SPACE = 2;
const TIGHTEN_WALLS_BY = 1.5;
const WALL_THICKNESS = 1;
const GRAVITY = 4;
/** matter works in pixels; one world unit is this many */
const PX = 50;
const STEP_MS = 1000 / 60;
const CURSOR_EASE_S = ((1 / 1.618033988749895) * 0.8) / 2.5;
/** How high the box's lid is, above every letter's starting point. */
const LID = 22;
/** As many letters as a complete name brings: four rows of the box's eight. */
export const RAIN_LETTERS = 32;

const VERTEX = /* glsl */ `
uniform vec3 lightPosition;
varying vec3 vNormal;
varying vec3 vLightVec;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
  vNormal = normalMatrix * normal;
  vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
  vLightVec = (viewMatrix * vec4(lightPosition, 1.0)).xyz - viewPos.xyz;
}`;
// glsl-dither/8x8: the thresholds verbatim
const BAYER = [
  0.015625, 0.515625, 0.140625, 0.640625, 0.046875, 0.546875, 0.171875, 0.671875, 0.765625, 0.265625, 0.890625, 0.390625, 0.796875, 0.296875, 0.921875, 0.421875, 0.203125, 0.703125, 0.078125, 0.578125, 0.234375, 0.734375, 0.109375, 0.609375,
  0.953125, 0.453125, 0.828125, 0.328125, 0.984375, 0.484375, 0.859375, 0.359375, 0.0625, 0.5625, 0.1875, 0.6875, 0.03125, 0.53125, 0.15625, 0.65625, 0.8125, 0.3125, 0.9375, 0.4375, 0.78125, 0.28125, 0.90625, 0.40625, 0.25, 0.75, 0.125, 0.625,
  0.21875, 0.71875, 0.09375, 0.59375, 1.0, 0.5, 0.875, 0.375, 0.96875, 0.46875, 0.84375, 0.34375,
];
const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 color;
uniform vec2 resolution;
uniform float ditherSize;
varying vec3 vNormal;
varying vec3 vLightVec;
float dither8x8(vec2 position, float brightness) {
  int index = int(mod(position.x, 8.0)) + int(mod(position.y, 8.0)) * 8;
  float limit = 0.0;
${BAYER.map((v, i) => `  if (index == ${i}) limit = ${v.toFixed(6)};`).join("\n")}
  return brightness < limit ? 0.0 : 1.0;
}
void main() {
  float diffuse = max(dot(normalize(vNormal), normalize(vLightVec)), 0.0);
  gl_FragColor = vec4(color * dither8x8(gl_FragCoord.xy / resolution.xy * ditherSize, diffuse), 1.0);
}`;

type Point = { x: number; y: number };

/** The wordmark's five letters, extruded and sized as the source's glyphs: about 25 tall, 7.3 deep, centred on the origin. */
function letters(): THREE.BufferGeometry[] {
  const shapes = SVGLoader.createShapes(new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${wordmark.path}"/></svg>`).paths[0]!)
    .map((shape) => ({ shape, box: new THREE.Box2().setFromPoints(shape.getPoints()) }))
    .sort((a, b) => a.box.min.x - b.box.min.x);
  const unit = 25 / Math.max(...shapes.map((s) => s.box.max.y - s.box.min.y));
  const depth = 7.3;
  return shapes.slice(0, 5).map(({ shape, box }) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
    const c = box.getCenter(new THREE.Vector2());
    g.translate(-c.x, -c.y, -depth / 2);
    g.scale(unit, -unit, 1); // SVG y runs down
    g.computeVertexNormals();
    return g;
  });
}

/** The 2D convex hull (monotone chain) of a geometry's x and y, scaled. */
function hull(geometry: THREE.BufferGeometry, scale: number): Point[] {
  const pos = geometry.getAttribute("position");
  const pts: Point[] = [];
  for (let i = 0; i < pos.count; i++) pts.push({ x: pos.getX(i) * scale, y: pos.getY(i) * scale });
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const chain = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...chain(pts), ...chain([...pts].reverse())];
}

/** The area centroid of a convex polygon. */
function centroid(poly: Point[]): Point {
  let a = 0, cx = 0, cy = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  });
  a *= 0.5;
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export type RainScene = {
  canvas: HTMLCanvasElement;
  /** step the fall `delta` seconds and draw; `still` draws without stepping */
  render: (delta: number, still?: boolean) => void;
  /** have `n` letters in the box: new ones fall from the top, the last ones in go first */
  count: (n: number) => void;
  /** solve the fall to rest at once */
  settle: () => void;
  /** which way is down on the card (x across, y up, in units of gravity): the letters fall that way */
  feel: (down: Point) => void;
  point: (at: Point | null) => void;
  dispose: () => void;
};

export function startRainScene(width: number, height: number): RainScene {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor("#000000", 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#000000");
  const camera = new THREE.PerspectiveCamera(FRAME.fov, width / height, 0.1, 1000);
  camera.position.copy(CAMERA.position);
  camera.rotation.copy(CAMERA.rotation);
  camera.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: FRAME.shift[0], offsetY: FRAME.shift[1], width: 1, height: 1 };
  camera.updateProjectionMatrix();

  const composer = new EffectComposer(renderer, { multisampling: 0 });
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new EffectPass(camera, new VignetteEffect({ blendFunction: BlendFunction.NORMAL, offset: 0.4, darkness: 0.6 })));
  composer.setSize(width, height);

  // the dither grid is measured against the canvas height, as the source measures it against the CSS height
  const uniforms = {
    color: { value: new THREE.Color(COLOR) },
    resolution: { value: new THREE.Vector2(height, height) },
    ditherSize: { value: DITHER },
    lightPosition: { value: LIGHT.clone() },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });

  // physics: the floor's top at y = 0, the walls' inner faces 1.5 in from the floor's ends
  const floorSize = 2.5 * COLUMNS;
  const engine = Matter.Engine.create({ gravity: { x: 0, y: 1, scale: (GRAVITY * PX) / 1e6 } });
  const wallX = floorSize / 2 - TIGHTEN_WALLS_BY + WALL_THICKNESS / 2;
  // and a lid, out of sight above where letters start, so a card held upside down keeps them in its box
  Matter.Composite.add(engine.world, [
    Matter.Bodies.rectangle(0, 0.5 * PX, floorSize * PX, WALL_THICKNESS * PX, { isStatic: true, friction: 0.5 }),
    Matter.Bodies.rectangle(wallX * PX, -LID * 0.5 * PX, WALL_THICKNESS * PX, (LID + 2) * PX, { isStatic: true, friction: 0.5 }),
    Matter.Bodies.rectangle(-wallX * PX, -LID * 0.5 * PX, WALL_THICKNESS * PX, (LID + 2) * PX, { isStatic: true, friction: 0.5 }),
    Matter.Bodies.rectangle(0, -(LID + 0.5) * PX, floorSize * PX, WALL_THICKNESS * PX, { isStatic: true, friction: 0.5 }),
  ]);
  const shapes = letters().map((geometry) => {
    const poly = hull(geometry, GLYPH_SCALE);
    return { geometry, poly, offset: centroid(poly) };
  });

  type Glyph = { mesh: THREE.Mesh; body: Matter.Body; offset: Point };
  const glyphs: Glyph[] = [];
  const drop = (i: number) => {
    const shape = shapes[i % shapes.length]!;
    const body = Matter.Bodies.fromVertices(0, 0, [shape.poly.map((p) => ({ x: (p.x - shape.offset.x) * PX, y: -(p.y - shape.offset.y) * PX }))], { friction: 0.5, frictionStatic: 0.5, frictionAir: 0, restitution: 0 });
    const mesh = new THREE.Mesh(shape.geometry, material);
    mesh.scale.setScalar(GLYPH_SCALE);
    // each letter takes the next column of the box, a row higher each time round, at a random height and angle, as the source spawns
    const random = Math.random();
    const x = (i % COLUMNS) * LETTER_CONTAINER - ((COLUMNS - 1) * LETTER_CONTAINER) / 2;
    const y = Math.floor(i / COLUMNS) * LETTER_CONTAINER * SAFE_RANDOM_SPACE * 0.5 + random * SAFE_RANDOM_SPACE + VISIBLE_HEIGHT;
    const angle = Math.PI / 2 + Math.PI * random;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    Matter.Body.setPosition(body, { x: (x + shape.offset.x * cos - shape.offset.y * sin) * PX, y: -(y + shape.offset.x * sin + shape.offset.y * cos) * PX });
    Matter.Body.setAngle(body, -angle);
    Matter.Composite.add(engine.world, body);
    scene.add(mesh);
    glyphs.push({ mesh, body, offset: shape.offset });
  };
  const lift = () => {
    const g = glyphs.pop();
    if (!g) return;
    Matter.Composite.remove(engine.world, g.body);
    scene.remove(g.mesh);
  };
  const sync = () => {
    for (const g of glyphs) {
      const a = -g.body.angle;
      const cos = Math.cos(a), sin = Math.sin(a);
      g.mesh.position.set(g.body.position.x / PX - (g.offset.x * cos - g.offset.y * sin), -g.body.position.y / PX - (g.offset.x * sin + g.offset.y * cos), 0);
      g.mesh.rotation.z = a;
    }
  };

  let acc = 0;
  const render = (delta: number, still = false) => {
    if (!still) {
      acc += delta * 1000;
      for (let n = 0; acc >= STEP_MS && n < 6; n++) {
        Matter.Engine.update(engine, STEP_MS);
        acc -= STEP_MS;
      }
      acc = Math.min(acc, STEP_MS);
    }
    sync();
    composer.render(delta);
  };
  const settle = () => {
    for (let i = 0; i < 60 * 20; i++) Matter.Engine.update(engine, STEP_MS);
    sync();
  };

  const point = (p: Point | null) => {
    const x = p?.x ?? 0, y = p?.y ?? 0;
    gsap.to(camera.rotation, { overwrite: true, duration: CURSOR_EASE_S, x: CAMERA.rotation.x + y * (Math.PI * 0.005), y: CAMERA.rotation.y - x * (Math.PI * 0.005), ease: "power2.out" });
    gsap.to(uniforms.lightPosition.value, { overwrite: true, duration: CURSOR_EASE_S, x: LIGHT.x + x, y: LIGHT.y + y * 2, ease: "power2.out" });
  };

  /** Gravity as the card feels it, in the card's plane (y up); matter's y runs down. */
  const feel = (down: Point) => {
    engine.gravity.x = down.x;
    engine.gravity.y = -down.y;
  };

  return {
    canvas,
    render,
    feel,
    count: (n) => {
      const want = Math.max(0, Math.min(RAIN_LETTERS, Math.round(n)));
      while (glyphs.length < want) drop(glyphs.length);
      while (glyphs.length > want) lift();
    },
    settle,
    point,
    dispose: () => {
      gsap.killTweensOf(camera.rotation);
      gsap.killTweensOf(uniforms.lightPosition.value);
      Matter.Engine.clear(engine);
      for (const s of shapes) s.geometry.dispose();
      material.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
