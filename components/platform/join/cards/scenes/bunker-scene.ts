// The Bunker card's picture: our Bunker Scene (the BLANK registry's bunker-scene, a port of basement.studio's lab experiment 32),
// run on its own canvas at the card's picture size and framed for a card. A concrete bunker at night with the BLANK wordmark
// extruded on its parapet; a red box hidden behind the facade is the light source of a god rays pass, so when it is on, red
// shafts push through every opening. Dust drifts in front and film noise sits on top. The card drives it: `render` each frame,
// `point` where the pointer is on the card (the camera eases there), and `light` once the name is complete, which flickers the
// hidden light on as the scene does 2.5 s after load.
//
// Differences from the registry component: no React, no listeners or observers (the badge calls in), and the card framing
// (`FRAME`), which moves the building right so the whole sign sits in front.
import gsap from "gsap";
import {
  BlendFunction,
  ClearPass,
  DepthMaskMaterial,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  GodRaysMaterial,
  KawaseBlurPass,
  KernelSize,
  NoiseEffect,
  RenderPass,
  Resolution,
  ShaderPass,
} from "postprocessing";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { wordmark } from "@/lib/mark/wordmark";

/** the bunker, served with the site (public/platform/pass/scenes, credited in CREDITS.md there) */
const ASSETS = "/platform/pass/scenes";
const CAMERA_POSITION = new THREE.Vector3(0.7507294368005816, -2, 8.688852630592953);
const CAMERA_TARGET = new THREE.Vector3(0.1, 0.55, 0);
/** The card's framing: a little wider than the scene's 10 degrees, the building moved right so the whole sign is in front. */
const FRAME = { fov: 15, shift: [-0.32, -0.075] as const };
const DURATION = 0.8 / ((1 + Math.sqrt(5)) / 2);
const FULL_ROTATION = DURATION * 80;
const AUTO_MOVE_MS = 2500;
const PARTICLES = 1000;
const RAYS = { samples: 100, density: 0.9, decay: 0.92, weight: 0.4, exposure: 0.4, clampMax: 1 };

/** The source's B U N K E R letters' node transform, and their combined local box, both read from bunker.glb. */
const SIGN_NODE = {
  position: new THREE.Vector3(6.001274108886719, 16.34449577331543, 4.43831205368042),
  quaternion: new THREE.Quaternion(0.7071068286895752, 0, 0, 0.7071067094802856),
  scale: new THREE.Vector3(0.005795000120997429, 0.002238180488348007, 0.005794999655336142),
};
const SIGN_BOX = { min: new THREE.Vector3(-1547.497802734375, 98.5570068359375, -199.35479736328125), max: new THREE.Vector3(-295.59637451171875, 148.5581817626953, -10.25799560546875) };
/** The front-face area of the six source letters; the wordmark is scaled to the same lit area, so the sign is as bright. */
const SIGN_FACE_AREA = 122202.1;
/** The wordmark's letters are set 22 units apart; the sign spaces them as BUNKER was, 44 at a 240 cap height. */
const MARK_GAP = 44;
const MARK_SOURCE_GAP = 22;

const PARTICLES_VERT = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }
float snoise2(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
uniform float uTime; uniform float uSize;
attribute float aScale;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  p.x += snoise2(vec2(position.x, uTime * 0.1)) * 0.5;
  p.y += snoise2(vec2(position.y, uTime * 0.1)) * 0.5;
  p.z += snoise2(vec2(position.z, uTime * 0.1)) * 0.5;
  vec4 view = viewMatrix * p;
  gl_Position = projectionMatrix * view;
  gl_PointSize = uSize * aScale * (1.0 / -view.z);
}`;
const PARTICLES_FRAG = /* glsl */ `
void main() { float d = distance(gl_PointCoord, vec2(0.5)); gl_FragColor = vec4(1.0, 1.0, 1.0, min(0.05 / d - 0.1, 0.25)); }`;

/** postprocessing's god-rays.frag: samples the blurred shafts. */
const GOD_RAYS_FRAG = `#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D map;
#else
uniform lowp sampler2D map;
#endif
void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){outputColor=texture2D(map,uv);}`;

const lightAt = new THREE.Vector3();

/**
 * GodRaysEffect as postprocessing 6.36 drew it, which later versions change: the light alone at half resolution with its own
 * depth, masked to what is in front of the scene, Kawase blurred, then the radial god rays shader; blended over with screen.
 */
class SourceGodRaysEffect extends Effect {
  private readonly lightScene = new THREE.Scene();
  private readonly screenPosition = new THREE.Vector2();
  private readonly targetA: THREE.WebGLRenderTarget;
  private readonly targetB: THREE.WebGLRenderTarget;
  private readonly targetLight: THREE.WebGLRenderTarget;
  private readonly renderPassLight: RenderPass;
  private readonly clearPass: ClearPass;
  private readonly blurPass: KawaseBlurPass;
  private readonly depthMask: DepthMaskMaterial;
  private readonly depthMaskPass: ShaderPass;
  private readonly godRaysPass: ShaderPass;
  private readonly resolution: Resolution;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>,
  ) {
    const map = new THREE.Uniform<THREE.Texture | null>(null);
    super("GodRaysEffect", GOD_RAYS_FRAG, { blendFunction: BlendFunction.SCREEN, attributes: EffectAttribute.DEPTH, uniforms: new Map<string, THREE.Uniform>([["map", map]]) });
    light.material.depthWrite = false;
    light.material.transparent = true;
    this.targetA = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.targetB = this.targetA.clone();
    map.value = this.targetB.texture;
    this.targetLight = new THREE.WebGLRenderTarget(1, 1);
    this.targetLight.depthTexture = new THREE.DepthTexture(1, 1);
    this.renderPassLight = new RenderPass(this.lightScene, camera);
    this.renderPassLight.clearPass.overrideClearColor = new THREE.Color(0);
    this.clearPass = new ClearPass(true, false, false);
    this.clearPass.overrideClearColor = new THREE.Color(0);
    this.blurPass = new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM });
    this.depthMask = new DepthMaskMaterial();
    this.depthMask.depthBuffer1 = this.targetLight.depthTexture;
    // DepthMaskMaterial.copyCameraSettings, which the typings don't declare
    (this.depthMask.uniforms.cameraNearFar!.value as THREE.Vector2).set(camera.near, camera.far);
    this.depthMask.defines.PERSPECTIVE_CAMERA = "1";
    this.depthMaskPass = new ShaderPass(this.depthMask);
    const rays = new GodRaysMaterial(this.screenPosition);
    rays.density = RAYS.density;
    rays.decay = RAYS.decay;
    rays.weight = RAYS.weight;
    rays.exposure = RAYS.exposure;
    rays.maxIntensity = RAYS.clampMax;
    rays.samples = RAYS.samples;
    this.godRaysPass = new ShaderPass(rays);
    this.resolution = new Resolution(undefined, Resolution.AUTO_SIZE, Resolution.AUTO_SIZE, 0.5);
  }

  override setDepthTexture(depthTexture: THREE.Texture, depthPacking: THREE.DepthPackingStrategies = THREE.BasicDepthPacking) {
    this.depthMask.depthBuffer0 = depthTexture;
    this.depthMask.depthPacking0 = depthPacking;
  }

  override update(renderer: THREE.WebGLRenderer) {
    const light = this.light;
    const parent = light.parent;
    const auto = light.matrixAutoUpdate;
    const saved = auto ? null : light.matrix.clone();
    // the light alone, in world space, then handed back to its parent
    light.material.depthWrite = true;
    light.matrixAutoUpdate = false;
    light.updateWorldMatrix(true, false);
    if (parent) light.matrix.copy(light.matrixWorld);
    this.lightScene.add(light);
    this.renderPassLight.render(renderer, this.targetLight, null);
    this.clearPass.render(renderer, this.targetA, null);
    this.depthMaskPass.render(renderer, this.targetLight, this.targetA);
    light.material.depthWrite = false;
    light.matrixAutoUpdate = auto;
    if (parent) {
      if (saved) light.matrix.copy(saved);
      parent.add(light);
    }
    lightAt.setFromMatrixPosition(light.matrixWorld).project(this.camera);
    this.screenPosition.set(Math.min(Math.max((lightAt.x + 1) * 0.5, -1), 2), Math.min(Math.max((lightAt.y + 1) * 0.5, -1), 2));
    this.blurPass.render(renderer, this.targetA, this.targetA);
    this.godRaysPass.render(renderer, this.targetA, this.targetB);
  }

  override setSize(width: number, height: number) {
    this.resolution.setBaseSize(width, height);
    const { width: w, height: h } = this.resolution;
    for (const t of [this.targetA, this.targetB, this.targetLight]) t.setSize(w, h);
    this.blurPass.resolution.copy(this.resolution);
  }

  override initialize(renderer: THREE.WebGLRenderer, alpha: boolean, frameBufferType: number) {
    for (const p of [this.blurPass, this.renderPassLight, this.depthMaskPass, this.godRaysPass]) p.initialize(renderer, alpha, frameBufferType);
    if (frameBufferType === undefined) return;
    for (const t of [this.targetA, this.targetB, this.targetLight]) {
      t.texture.type = frameBufferType as THREE.TextureDataType;
      if (renderer.outputColorSpace === THREE.SRGBColorSpace) t.texture.colorSpace = THREE.SRGBColorSpace;
    }
  }

  override dispose() {
    super.dispose();
    for (const t of [this.targetA, this.targetB, this.targetLight]) t.dispose();
    for (const p of [this.blurPass, this.renderPassLight, this.clearPass, this.depthMaskPass, this.godRaysPass]) p.dispose();
  }
}

/** The wordmark extruded into the space the six source letters filled, at their lit area, centred on their box. */
function markGeometry() {
  const extra = MARK_GAP - MARK_SOURCE_GAP;
  // the wordmark is one even-odd path; its letters are its shapes, left to right, each spaced out by `extra`
  const shapes = SVGLoader.createShapes(new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${wordmark.path}"/></svg>`).paths[0]!)
    .map((shape) => ({ shape, x: new THREE.Box2().setFromPoints(shape.getPoints()).min.x }))
    .sort((a, b) => a.x - b.x)
    .map(({ shape }, i) => {
      const moved = new THREE.Shape(shape.getPoints().map((p) => new THREE.Vector2(p.x + i * extra, p.y)));
      moved.holes = shape.holes.map((h) => new THREE.Path(h.getPoints().map((p) => new THREE.Vector2(p.x + i * extra, p.y))));
      return moved;
    });
  const area = (pts: THREE.Vector2[]) => Math.abs(THREE.ShapeUtils.area(pts));
  const markArea = shapes.reduce((sum, s) => sum + area(s.getPoints()) - s.holes.reduce((h, hole) => h + area(hole.getPoints()), 0), 0);
  const k = Math.sqrt(SIGN_FACE_AREA / markArea);
  const geometry = new THREE.ExtrudeGeometry(shapes, { depth: SIGN_BOX.max.y - SIGN_BOX.min.y, bevelEnabled: false, curveSegments: 1 });
  const width = (shapes.length - 1) * extra + wordmark.width;
  const x0 = (SIGN_BOX.min.x + SIGN_BOX.max.x) / 2 - (width * k) / 2;
  const z0 = (SIGN_BOX.min.z + SIGN_BOX.max.z) / 2 - (wordmark.height * k) / 2;
  // (sx, sy, e) -> (x0 + k sx, yMax - e, z0 + k sy): the shape lies in the letters' x/z plane and is extruded along their y
  // biome-ignore format: matrix rows
  geometry.applyMatrix4(new THREE.Matrix4().set(
    k, 0, 0, x0,
    0, 0, -1, SIGN_BOX.max.y,
    0, k, 0, z0,
    0, 0, 0, 1,
  ));
  return geometry;
}

/** The bunker's LIGHT material, as GLTFLoader builds it from bunker.glb. */
const lightMaterial = () =>
  new THREE.MeshStandardMaterial({
    name: "LIGHT",
    color: new THREE.Color().setRGB(0.8000000715255737, 0, 0.018522009253501892, THREE.LinearSRGBColorSpace),
    emissive: new THREE.Color().setRGB(1, 0.2411976158618927, 0.05615156143903732, THREE.LinearSRGBColorSpace),
    roughness: 0.5,
    metalness: 0,
    side: THREE.DoubleSide,
  });

function disposeAll(object: THREE.Object3D) {
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Points)) return;
    node.geometry.dispose();
    for (const m of [node.material].flat() as THREE.Material[]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

export type BunkerScene = {
  canvas: HTMLCanvasElement;
  render: (delta: number, still?: boolean) => void;
  point: (at: { x: number; y: number } | null) => void;
  /** switch the hidden light on with the scene's flicker; `now` sets it on at once */
  light: (now?: boolean) => void;
  dark: () => void;
  dispose: () => void;
};

/** Load the bunker and resolve with the scene once it can draw. Rejects when WebGL or the model can't be had. */
export async function startBunkerScene(width: number, height: number): Promise<BunkerScene> {
  const gltf = await new GLTFLoader().loadAsync(`${ASSETS}/bunker.glb`);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 8.8, 9.6);
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const camera = new THREE.PerspectiveCamera(FRAME.fov, width / height, 0.1, 1000);
  camera.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: FRAME.shift[0], offsetY: FRAME.shift[1], width: 1, height: 1 };
  camera.position.copy(CAMERA_POSITION);
  camera.rotation.set(0.3679671281735305, 0.06208526103691726, -0.023915566989092085);
  camera.updateProjectionMatrix();

  const world = new THREE.Group();
  world.rotation.y = -Math.PI / 5.5;
  scene.add(world);
  const bunker = new THREE.Group();
  bunker.position.set(0, -3, 0);
  bunker.scale.setScalar(0.2);
  world.add(bunker);
  // the hidden red box behind the facade: the god rays' light, off until the name is complete
  const sun = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1, 2.55), new THREE.MeshBasicMaterial({ color: "#ff0000" }));
  sun.position.set(-0.1, -0.15, -0.45);
  sun.visible = false;
  world.add(sun);

  const positions = new Float32Array(PARTICLES * 3).map(() => (Math.random() - 0.5) * 10);
  const dust = new THREE.BufferGeometry();
  dust.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  dust.setAttribute("aScale", new THREE.BufferAttribute(new Float32Array(PARTICLES).fill(1), 1));
  const dustMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: 25 } },
    vertexShader: PARTICLES_VERT,
    fragmentShader: PARTICLES_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.Points(dust, dustMaterial);
  scene.add(particles);

  // the model's own BUNKER letters go; the wordmark takes their place, in their material
  const replaced: THREE.Object3D[] = [];
  gltf.scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = node.material as THREE.Material;
    if (material instanceof THREE.MeshStandardMaterial && material.name === "Mat_in") material.fog = false;
    if (material.name === "LIGHT") replaced.push(node);
  });
  for (const node of replaced) {
    disposeAll(node);
    node.removeFromParent();
  }
  const mark = new THREE.Mesh(markGeometry(), lightMaterial());
  mark.position.copy(SIGN_NODE.position);
  mark.quaternion.copy(SIGN_NODE.quaternion);
  mark.scale.copy(SIGN_NODE.scale);
  gltf.scene.add(mark);
  bunker.add(gltf.scene);

  const composer = new EffectComposer(renderer, { multisampling: 0, frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));
  const rays = new SourceGodRaysEffect(camera, sun);
  const noise = new NoiseEffect({ blendFunction: BlendFunction.COLOR_DODGE });
  noise.blendMode.opacity.value = 0.75;
  composer.addPass(new EffectPass(camera, rays, noise));
  composer.setSize(width, height);

  // the camera's position is the target's spherical offset itself, without adding the target back, as the source does
  const offset = new THREE.Vector3();
  const spherical = new THREE.Spherical();
  const at = (x: number, y: number) => {
    offset.copy(CAMERA_POSITION).sub(CAMERA_TARGET);
    spherical.setFromVector3(offset);
    spherical.theta += (Math.PI * x) / 40;
    spherical.phi -= (Math.PI * y) / 30;
    return offset.setFromSpherical(spherical);
  };
  const look = () => camera.lookAt(CAMERA_TARGET);
  camera.position.copy(at(0, 1));
  look();
  const orbit = { angle: 0, on: true };
  let back = 0;
  const point = (p: { x: number; y: number } | null) => {
    window.clearTimeout(back);
    if (!p) {
      back = window.setTimeout(() => void (orbit.on = true), AUTO_MOVE_MS);
      return;
    }
    orbit.on = false;
    const to = at(p.x, p.y);
    gsap.to(camera.position, { overwrite: true, duration: DURATION, x: to.x, y: to.y, z: to.z, ease: "power2.out", onUpdate: look });
  };

  // the scene's flicker: on, off, on, off, on, in 0.05 s and 0.2 s steps
  let flicker: gsap.core.Timeline | null = null;
  const show = (v: boolean) => () => void (sun.visible = v);
  const light = (now = false) => {
    flicker?.kill();
    if (now) return show(true)();
    flicker = gsap.timeline().call(show(true)).to({}, { duration: 0.05 }).call(show(false)).to({}, { duration: 0.05 }).call(show(true)).to({}, { duration: 0.05 }).call(show(false)).to({}, { duration: 0.2 }).call(show(true));
  };
  const dark = () => {
    flicker?.kill();
    sun.visible = false;
  };

  let elapsed = 0;
  const render = (delta: number, still = false) => {
    if (!still) {
      elapsed += delta;
      if (orbit.on && !gsap.isTweening(camera.position)) {
        orbit.angle += (delta / FULL_ROTATION) * Math.PI * 2;
        camera.position.copy(at(Math.sin(orbit.angle), Math.cos(orbit.angle)));
        look();
      }
    }
    dustMaterial.uniforms.uTime!.value = elapsed;
    composer.render(delta);
  };

  return {
    canvas,
    render,
    point,
    light,
    dark,
    dispose: () => {
      window.clearTimeout(back);
      flicker?.kill();
      gsap.killTweensOf(camera.position);
      disposeAll(gltf.scene);
      disposeAll(sun);
      disposeAll(particles);
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
