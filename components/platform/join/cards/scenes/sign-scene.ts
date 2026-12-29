// The Sign card's picture: our Neon Sign Scene (the BLANK registry's neon-sign-scene, a port of basement.studio's lab experiment
// 36), run on its own canvas at the card's picture size and framed for a card. A lightbox with the BLANK wordmark hangs in a dark
// room corner; lights sliding past the room sweep the walls through an environment map that a cube camera redraws each frame;
// film noise, bloom and a vignette sit on top. The card drives it: `render` each frame it is seen, `point` where the pointer is
// on the card (the camera eases there, so the lantern moves with it), and `light` once the name is complete, which flickers
// the sign on as the scene does two seconds after load.
//
// Differences from the registry component: no React, no listeners or observers of its own (the badge calls in), RGBELoader in
// place of HDRLoader (three 0.170 has only the older name, same file format), and the card framing (`FRAME`).
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { wordmark } from "@/lib/mark/wordmark";

gsap.registerPlugin(CustomEase);

/** the room, the sign and the panorama, served with the site (public/platform/pass/scenes, credited in CREDITS.md there) */
const ASSETS = "/platform/pass/scenes";
const CAMERA_POSITION = new THREE.Vector3(3.8974264860083605, 0.82, -2.3958733109675228);
const CAMERA_TARGET = new THREE.Vector3(-0.15, 2.25, 1.12);
/** The card's framing: a wider lens than the scene's 10 degrees, and the picture shifted down so the sign hangs in the upper part. */
const FRAME = { fov: 14, shift: [0, 0.16] as const };
/** the source's gsap DURATION, 0.8 over the golden ratio */
const DURATION = 0.8 / ((1 + Math.sqrt(5)) / 2);
const FULL_ROTATION = DURATION * 80;
/** how long after the pointer leaves the camera goes back to its slow orbit */
const AUTO_ROTATE_MS = 2500;
const ROTATION = { x: 1 / 30, y: 1 / 40 };
const NEON = 0.54;
const AMBIENT: [number, number] = [0.02, 1];
const SPOTS = [2, 0, 2, 0, 2, 0];
const SPOT_INTERVAL = 120;
const SPOT_SPEED = 35;
const PARTICLES = 1000;
// The wordmark's box in the sign's 1024 px emission texture, measured from the source texture; its letters are painted out first.
const WORDMARK = { centerX: 491.5, centerY: 487, width: 413 };
const LETTER_RECT = { x: 281, y: 451, width: 421, height: 100 };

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

/** postprocessing 6.36's luminance pass, which weights each colour by its own luminance; later versions bloom brighter. */
const LUMINANCE_FRAG_636 = `#include <common>
#ifdef FRAMEBUFFER_PRECISION_HIGH
uniform mediump sampler2D inputBuffer;
#else
uniform lowp sampler2D inputBuffer;
#endif
#ifdef RANGE
uniform vec2 range;
#elif defined(THRESHOLD)
uniform float threshold;uniform float smoothing;
#endif
varying vec2 vUv;void main(){vec4 texel=texture2D(inputBuffer,vUv);float l=luminance(texel.rgb);
#ifdef RANGE
float low=step(range.x,l);float high=step(l,range.y);l*=low*high;
#elif defined(THRESHOLD)
l=smoothstep(threshold,threshold+smoothing,l)*l;
#endif
#ifdef COLOR
gl_FragColor=vec4(texel.rgb*clamp(l,0.0,1.0),l);
#else
gl_FragColor=vec4(l);
#endif
}`;

/** The model's sign texture with our wordmark painted in place of its letters. */
function signTexture(source: THREE.Texture) {
  const image = source.image as HTMLImageElement | ImageBitmap;
  const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const s = image.width / 1024;
  ctx.fillStyle = "#fff";
  ctx.fillRect(LETTER_RECT.x * s, LETTER_RECT.y * s, LETTER_RECT.width * s, LETTER_RECT.height * s);
  const k = (WORDMARK.width / wordmark.width) * s;
  ctx.setTransform(k, 0, 0, k, WORDMARK.centerX * s - (wordmark.width * k) / 2, WORDMARK.centerY * s - (wordmark.height * k) / 2);
  ctx.fillStyle = "#000";
  ctx.fill(new Path2D(wordmark.path), "evenodd");
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = source.flipY;
  t.colorSpace = source.colorSpace;
  t.wrapS = source.wrapS;
  t.wrapT = source.wrapT;
  t.channel = source.channel;
  return t;
}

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

export type SignScene = {
  /** the canvas it draws into, `width` by `height` */
  canvas: HTMLCanvasElement;
  /** draw one frame, `delta` seconds after the last; `still` draws without moving anything */
  render: (delta: number, still?: boolean) => void;
  /** where the pointer is on the card, -1..1 across and up; null when it has left */
  point: (at: { x: number; y: number } | null) => void;
  /** switch the sign on with the scene's flicker; `now` sets it on at once */
  light: (now?: boolean) => void;
  /** switch it off again, for a name that is no longer complete */
  dark: () => void;
  dispose: () => void;
};

/** Load the room and the sign, and resolve with the scene once it can draw. Rejects when WebGL or the assets can't be had. */
export async function startSignScene(width: number, height: number): Promise<SignScene> {
  const [gltf, environment] = await Promise.all([new GLTFLoader().loadAsync(`${ASSETS}/neon-sign.glb`), new RGBELoader().loadAsync(`${ASSETS}/potsdamer-platz-1k.hdr`)]);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const ambient = new THREE.AmbientLight(0xffffff, AMBIENT[0]);
  scene.add(ambient);
  const camera = new THREE.PerspectiveCamera(FRAME.fov, width / height, 0.1, 10);
  camera.view = { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: FRAME.shift[0], offsetY: FRAME.shift[1], width: 1, height: 1 };
  camera.position.copy(CAMERA_POSITION);
  camera.lookAt(CAMERA_TARGET);
  camera.updateProjectionMatrix();

  // the environment: the city panorama with six white rect lights sliding past it, redrawn into a cube map every frame
  const envScene = new THREE.Scene();
  const envTarget = new THREE.WebGLCubeRenderTarget(256);
  envTarget.texture.type = THREE.HalfFloatType;
  const cubeCamera = new THREE.CubeCamera(1, 1000, envTarget);
  envScene.add(cubeCamera);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  envScene.background = environment;
  const spotsOuter = new THREE.Group();
  spotsOuter.position.set(0, 4, 0);
  spotsOuter.rotation.set(0, 0, -Math.PI / 2);
  const track = new THREE.Group();
  spotsOuter.add(track);
  const spotMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color("white").multiplyScalar(5), side: THREE.DoubleSide, toneMapped: false });
  const plane = new THREE.PlaneGeometry();
  SPOTS.forEach((x, i) => {
    const spot = new THREE.Mesh(plane, spotMaterial);
    spot.rotation.set(Math.PI / 2, 0, 0);
    spot.position.set(x, 4, i * 6);
    spot.scale.set(4, 1, 1);
    track.add(spot);
  });
  envScene.add(spotsOuter);

  const positions = new Float32Array(PARTICLES * 3).map(() => (Math.random() - 0.5) * 10);
  const dust = new THREE.BufferGeometry();
  dust.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  dust.setAttribute("aScale", new THREE.BufferAttribute(new Float32Array(PARTICLES).fill(1), 1));
  const dustMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: 10 } },
    vertexShader: PARTICLES_VERT,
    fragmentShader: PARTICLES_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.Points(dust, dustMaterial);
  scene.add(particles);

  const world = new THREE.Group();
  world.position.set(-0.5, 1.25, 0.95);
  scene.add(world);
  let sign: THREE.MeshStandardMaterial | null = null;
  let printed: THREE.Texture | null = null;
  gltf.scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = node.material as THREE.MeshStandardMaterial;
    material.envMap = envTarget.texture;
    if (material.name === "SCENE.001") material.envMapIntensity = 0.08;
    if (material.name !== "Cartel.001") return;
    material.toneMapped = false;
    material.emissive.setRGB(0, 0, 0);
    material.emissiveIntensity = 1;
    material.envMapIntensity = 0;
    sign = material;
    if (!material.emissiveMap) return;
    printed = signTexture(material.emissiveMap);
    if (!printed) return;
    material.map?.dispose();
    material.emissiveMap.dispose();
    material.normalMap?.dispose();
    material.map = printed;
    material.emissiveMap = printed;
    material.normalMap = null; // it only embossed the old letters
    material.needsUpdate = true;
  });
  world.add(gltf.scene);

  // fewer samples than the scene's 8: the card is small, and this draws every frame of a phone
  const composer = new EffectComposer(renderer, { multisampling: 2, frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));
  const noise = new NoiseEffect({ blendFunction: BlendFunction.COLOR_DODGE });
  noise.blendMode.opacity.value = 0.2;
  const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, radius: 0.64, luminanceThreshold: 0.87, luminanceSmoothing: 0.4 });
  bloom.luminanceMaterial.fragmentShader = LUMINANCE_FRAG_636;
  bloom.luminanceMaterial.needsUpdate = true;
  const vignette = new VignetteEffect({ offset: 0.46, darkness: 0.64 });
  vignette.blendMode.opacity.value = 0.73;
  composer.addPass(new EffectPass(camera, noise, bloom, vignette));
  composer.setSize(width, height);

  // the camera sits on a sphere round the sign; the pointer, or the slow orbit, picks a point on it
  const offset = new THREE.Vector3();
  const spherical = new THREE.Spherical();
  const look = () => camera.lookAt(CAMERA_TARGET);
  const at = (x: number, y: number) => {
    offset.copy(CAMERA_POSITION).sub(CAMERA_TARGET);
    spherical.setFromVector3(offset);
    spherical.theta += Math.PI * x * ROTATION.x;
    spherical.phi -= Math.PI * y * ROTATION.y;
    return offset.setFromSpherical(spherical).add(CAMERA_TARGET);
  };
  const orbit = { angle: 0, on: true };
  let back = 0;
  const point = (p: { x: number; y: number } | null) => {
    window.clearTimeout(back);
    if (!p) {
      back = window.setTimeout(() => void (orbit.on = true), AUTO_ROTATE_MS);
      return;
    }
    orbit.on = false;
    const to = at(p.x, p.y);
    gsap.to(camera.position, { overwrite: true, duration: DURATION, x: to.x, y: to.y, z: to.z, ease: "power2.out", onUpdate: look });
  };

  // the sign and the room's ambient light follow one value; the flicker is the scene's: on, fade, on, fade, then a slow rise
  const setNeon = (v: number) => {
    ambient.intensity = THREE.MathUtils.lerp(AMBIENT[0], AMBIENT[1], v);
    (sign as THREE.MeshStandardMaterial | null)?.emissive.setRGB(v, v, v);
  };
  const neon = { value: 0 };
  let flicker: gsap.core.Timeline | null = null;
  const ease = CustomEase.create("signDefault", "M0,0 C0.30,0.35 0.40,1 1,1");
  const light = (now = false) => {
    flicker?.kill();
    if (now) return setNeon((neon.value = NEON));
    flicker = gsap
      .timeline({ onUpdate: () => setNeon(neon.value) })
      .set(neon, { value: NEON })
      .to(neon, { value: 0, duration: 0.25, delay: 0.2, ease })
      .set(neon, { value: NEON })
      .to(neon, { value: 0, duration: 0.25, delay: 0.2, ease })
      .to(neon, { value: NEON, duration: 2, delay: 1, ease: "sine.out" });
  };
  const dark = () => {
    flicker?.kill();
    setNeon((neon.value = 0));
  };

  let elapsed = 0;
  const render = (delta: number, still = false) => {
    if (!still) {
      elapsed += delta;
      track.position.z += delta * SPOT_SPEED;
      if (track.position.z > SPOT_INTERVAL) track.position.z = -SPOT_INTERVAL;
      if (orbit.on && !gsap.isTweening(camera.position)) {
        orbit.angle += (delta / FULL_ROTATION) * Math.PI * 2;
        camera.position.copy(at(Math.sin(orbit.angle), Math.cos(orbit.angle)));
        look();
      }
    }
    dustMaterial.uniforms.uTime!.value = elapsed;
    cubeCamera.update(renderer, envScene);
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
      disposeAll(particles);
      disposeAll(spotsOuter);
      printed?.dispose();
      environment.dispose();
      envTarget.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
