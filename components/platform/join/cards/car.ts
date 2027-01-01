// The Car card: the homepage's Formula 1 car as a thermal camera sees it. Each part is as hot as it is on a real one: the
// tyres and the brakes inside them, the engine and its exhaust, the radiators, the driver; the wings and the nose stay cold.
// It warms up as the name is typed, the hottest parts first, and the heat streams off behind it.
//
// car.webp is not a picture of that but what it is made from, at the card's own 1200x1696: red is the car's shading, green how
// hot each point gets, blue its silhouette. The colours are made here, so the car is never scaled up. Without WebGL2 there are
// two stills, car-dark.webp and car-hot.webp.
//
// Car: "Aston Martin F1 AMR23 2023" by Redgrund, CC BY 4.0, the model already used and credited in public/f1.
import { heat } from "@/lib/crew/pass";
import type { Words } from "./front";
import { bitmap, pause, type Art, type Kit } from "./gl";
import { printName } from "./words";

export const carWords = (c: CanvasRenderingContext2D, d: Words, font: string) => printName(c, d, font, { name: "#fff", role: "#a3a3a3" });

// r shading, g temperature, a silhouette; each already times the silhouette, so they can be blurred
const UNPACK = `#version 300 es
precision highp float; uniform sampler2D tex; in vec2 uv; out vec4 o;
void main(){ vec3 c = texture(tex, vec2(uv.x, 1. - uv.y)).rgb; float a = smoothstep(.1, .9, c.b); o = vec4(c.r * a, c.g * a, c.g * c.g * c.g * a, a); }`;

const stops = heat.map((h) => `vec3(${[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).join()})`);
const THERMAL = `#version 300 es
precision highp float;
uniform sampler2D L0, L1, L2, L3; uniform float fill, t, tilt; in vec2 uv; out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return .65 * vn(p) + .35 * vn(p * 2.03 + 7.1); }
// one way only, cold to hot: black, deep blue, then our heat, and white where it is hottest
vec3 thermal(float x){ vec3 c[12] = vec3[12](vec3(.0275), vec3(.03, .07, .22), ${stops.join()}, vec3(1., .93, .8));
  x = clamp(x, 0., 1.) * 11.; int i = int(min(x, 10.)); float f = x - float(i); return mix(c[i], c[i + 1], f * f * (3. - 2. * f)); }
// the way the car came from, on the card
const vec2 BACK = normalize(vec2(.60, .55));
void main(){
  // air over something hot bends what is behind it
  float air = texture(L2, uv).b * fill;
  vec2 bend = (vec2(fbm(uv * vec2(26., 34.) - BACK * t * 2.2), fbm(uv * vec2(30., 24.) + 9. - BACK * t * 2.6)) - .5) * .006 * smoothstep(.04, .3, air);
  vec4 c = texture(L0, uv + bend), near_ = texture(L1, uv + bend);
  float a = c.a, shade = c.r / max(a, 1e-3), temp = c.g / max(a, 1e-3);
  // heat soaks out of each part into what is round it
  float soak = near_.g / max(near_.a, 1e-3);
  temp = mix(temp, soak, .35);
  // the hottest get there first
  float rise = smoothstep(0., 1., fill * 1.75 - (1. - temp) * .75);
  float live = temp + .035 * (fbm(uv * 9. - BACK * t * .35) - .5) + .02 * sin(t * 1.3 + temp * 9.) + tilt * .07;
  // the form stays readable because the lit side reads a little hotter
  float value = mix(.055 + .09 * shade * shade, .13 + live * .80 + (shade - .5) * .17, rise);
  vec3 col = thermal(value) * mix(1., .62 + .55 * shade, .75);
  // a thin cool line where the body turns away
  float rim = smoothstep(.0, .5, a - near_.a);
  col += vec3(.10, .20, .42) * rim * (.25 + .5 * rise) * (1. - temp);

  // what is off the car: a glow close to the hot parts, and a wake of it drawn out behind
  float wake = 0., sum = 0.;
  vec2 side = vec2(-BACK.y, BACK.x);
  float weave = fbm(vec2(dot(uv, side) * 30., dot(uv, BACK) * 5. - t * 1.5)) - .5;
  for (int i = 0; i < 14; i++) { float d = float(i) / 13., w = exp(-d * 2.2);
    wake += texture(L2, uv - BACK * d * .30 + side * weave * .03 * d).b * w; sum += w; }
  wake = wake / sum * (.62 + .9 * (fbm(vec2(dot(uv, side) * 46., dot(uv, BACK) * 4. - t * 2.4)) ));
  float glow = texture(L2, uv).b * .55 + texture(L3, uv).b * .5;
  float off = fill * (glow * .62 + wake * .95);
  vec3 ground = thermal(off * .92) * smoothstep(.0, .16, off);
  // the print stays clear
  ground *= 1. - .55 * smoothstep(.52, .78, uv.y) * smoothstep(.95, .5, uv.x);
  col = mix(max(vec3(.0275), ground), col, smoothstep(.15, .85, a));
  col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  o = vec4(col, 1.);
}`;

/** The blurs are made once, a step at a time; after that a frame is a single pass. */
export async function carArt(k: Kit, car: string): Promise<Art | null> {
  const { gl, run } = k;
  const [unpack, thermal, blur, picture] = await Promise.all([k.program(UNPACK), k.program(THERMAL), k.blurrer(), bitmap(car)]);
  if (!unpack || !thermal || !blur) return null;
  const sheet = run(() => {
    gl.activeTexture(gl.TEXTURE0);
    const t = k.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    picture.close();
    return t;
  });
  await pause();
  const levels = run(() => {
    const sharp = k.target(1200, 1696);
    gl.useProgram(unpack.p);
    k.pass(sharp, sheet);
    const near = blur(sharp.t, 600, 848);
    const wide = blur(blur(near.t, 300, 424).t, 150, 212);
    const far = blur(wide.t, 75, 106);
    // smoothed back up, or it would show as squares
    const made = [sharp.t, near.t, blur(wide.t, 300, 424).t, blur(blur(far.t, 38, 53).t, 150, 212).t];
    gl.useProgram(thermal.p);
    made.forEach((_, i) => gl.uniform1i(thermal.at(`L${i}`), i));
    return made;
  });
  const [uFill, uTime, uTilt] = [thermal.at("fill"), thermal.at("t"), thermal.at("tilt")];
  return {
    draw: ({ fill, time, tilt, still }) => {
      gl.useProgram(thermal.p);
      k.bind(levels);
      gl.uniform1f(uFill, fill);
      gl.uniform1f(uTime, still ? 3 : time);
      gl.uniform1f(uTilt, tilt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return fill > 0;
    },
    dispose: k.dispose,
  };
}
