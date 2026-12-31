// The Black card. A true black card with the BI mark raised out of it in black lacquer: you see it because light crosses it.
// With no name on it there is only the black; the mark comes out of it as the name is typed. Typing also pulls a long studio light across the relief, edged in our heat while it moves; at rest it cools to plain white.
//
import { heat, PASS } from "@/lib/crew/pass";
import { BI } from "@/lib/mark/bi-icon";
import type { Words } from "./front";
import { pause, type Art, type Kit } from "./gl";

const { width: W, height: H } = PASS;
const S = 4, PW = W * S, PH = H * S;
/** Where the mark sits on the card, how high it stands, and how round its rim is. */
const MARK = { x: 18, y: 198, w: 264, k: 0.36, eps: 1.5 };

/**
 * The mark's height. Each letter is a film stretched over its own outline and blown up (Poisson, coarse to fine), so the
 * outline is exactly the mark's and only the top is round. Two numbers a pixel: the film, and how much of it is mark.
 */
async function solve() {
  let u: Float32Array | null = null, pw = 0;
  let mask!: Uint8ClampedArray;
  for (const div of [16, 8, 4, 2, 1]) {
    await pause();
    let since = performance.now();
    const w = PW / div, h = PH / div;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const z = (MARK.w / BI.width) * (w / W);
    g.setTransform(z, 0, 0, z, MARK.x * (w / W), MARK.y * (h / H));
    g.fill(new Path2D(BI.path), "evenodd");
    mask = g.getImageData(0, 0, w, h).data;
    const v = new Float32Array(w * h);
    const cell = 1 / (w / W), f = cell * cell;
    const list = new Int32Array(w * h); let len = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (mask[i * 4 + 3]! > 127) { list[len++] = i; if (u) v[i] = u[(y >> 1) * pw + (x >> 1)]!; } }
    const om = div > 4 ? 1.7 : 1.5;
    for (let n = 0; n < (div > 4 ? 120 : div > 1 ? 24 : 8); n++) {
      // it takes a fifth of a second in all, so the page gets a turn between sweeps
      if (performance.now() - since > 6) { await pause(); since = performance.now(); }
      for (let q = 0; q < len; q++) { const i = list[n & 1 ? len - 1 - q : q]!; v[i] = v[i]! + om * ((v[i - 1]! + v[i + 1]! + v[i - w]! + v[i + w]! + f) / 4 - v[i]!); }
    }
    u = v; pw = w;
  }
  await pause();
  const out = new Float32Array(PW * PH * 2);
  for (let i = 0; i < PW * PH; i++) { out[i * 2] = u![i]!; out[i * 2 + 1] = mask[i * 4 + 3]! / 255; }
  return out;
}

let solved: Promise<Float32Array> | undefined;
const field = () => (solved ??= solve());

const HEAT = heat.map((h) => `vec3(${[1, 3, 5].map((i) => ((parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2).toFixed(4)).join()})`).join();
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D t; uniform sampler2D ao; in vec2 uv; uniform float at, power, heat, paint, k, eps, out_; out vec4 o;
float ht(ivec2 p){float u=texelFetch(t,clamp(p,ivec2(0),ivec2(${PW - 1},${PH - 1})),0).r;return k*(sqrt(2.*u+eps)-sqrt(eps));}
vec3 ramp(float x){vec3 c[9]=vec3[9](${HEAT});x=clamp(x,0.,1.)*8.;int i=int(min(x,7.));return mix(c[i],c[i+1],x-float(i));}
void main(){
  ivec2 p=ivec2(gl_FragCoord.x,${PH}.-gl_FragCoord.y);
  vec2 P=(vec2(p)+.5)/${S}.;
  float m=texelFetch(t,p,0).g;
  float gx=0.,gy=0.;
  for(int j=-1;j<=1;j++){float w=j==0?2.:1.;gx+=w*(ht(p+ivec2(1,j))-ht(p+ivec2(-1,j)));gy+=w*(ht(p+ivec2(j,1))-ht(p+ivec2(j,-1)));}
  vec2 g=vec2(gx,gy)*${S}./8.;
  vec3 N=normalize(vec3(-g,1.));
  vec3 V=normalize(vec3(150.,190.,1300.)-vec3(P,0.));
  vec3 R=reflect(-V,N);
  float F=.04+.96*pow(1.-max(dot(N,V),0.),5.);
  float up=smoothstep(-.35,.15,R.z);
  vec2 Q=P+R.xy/max(R.z,.05)*420.;
  // key: one long softbox travelling left to right, hot inside, feathered outside
  vec2 c=mix(vec2(-620.,-120.),vec2(560.,-330.),at);
  vec2 q=Q-c; float s=sin(-.42),d=cos(-.42); q=vec2(d*q.x+s*q.y,-s*q.x+d*q.y);
  vec2 e=abs(q)-vec2(15.,440.); float sd=length(max(e,0.))+min(max(e.x,e.y),0.)-80.;
  float core=smoothstep(26.,-60.,sd)*mix(.35,1.,smoothstep(-95.,95.,q.x)), halo=exp(-max(sd,0.)/90.);
  vec3 cool=vec3(core*34.+halo*halo*1.1);
  float w=clamp(sd/150.,0.,1.);
  vec3 warm=vec3(core*30.)+pow(ramp(1.-w),vec3(1.25))*30.*smoothstep(-30.,10.,sd)*smoothstep(1.,.6,w);
  vec3 key=mix(cool,warm,heat);
  // a big dim window behind the reader's shoulder, and a low strip so no edge is ever lost
  vec2 fq=Q-vec2(-560.,520.); float win=smoothstep(520.,60.,length(fq*vec2(1.,.7)));
  float edge=exp(-pow((R.z-.2)/.16,2.))*pow(max(0.,dot(normalize(R.xy+1e-4),normalize(vec2(.35,-.94)))),1.5);
  float low=exp(-pow(length((Q-vec2(620.,600.))*vec2(1.,.7))/300.,2.));
  vec3 L=(key*power+win*win*1.6+low*.55+edge*.3)*F*up;
  float a=texture(ao,(vec2(p)+.5)/vec2(${PW}.,${PH}.)).r;
  float pool=exp(-pow(length((P-vec2(mix(-120.,230.,at),40.))/vec2(210.,260.)),2.));
  float ground=.00030+.00026*pool*power;
  // how far the mark is out of the black
  ground*=mix(1.,.1,a*out_);
  vec3 col=mix(vec3(ground),L*paint+.00006,m*out_);
  col=1.-exp(-col*1.5);
  col=pow(col,vec3(1./2.2));
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  o=vec4(col+(n-.5)/255.,1.);
}`;
const REST = 0.6;

export async function blackArt(k: Kit): Promise<Art | null> {
  const { gl, run } = k;
  const [lamp, f] = await Promise.all([k.program(FS), field()]);
  if (!lamp) return null;
  // the ground is darkest close to the relief
  const [w, h] = [75, 106];
  let a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = f[((y * 16 + 8) * PW + x * 16 + 8) * 2 + 1]!;
  for (let n = 0; n < 10; n++) {
    const b = a.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) b[y * w + x] = (a[y * w + x - 1]! + a[y * w + x + 1]! + a[(y - 1) * w + x]! + a[(y + 1) * w + x]!) / 4;
    a = b;
  }
  await pause();
  const maps = run(() => {
    gl.activeTexture(gl.TEXTURE0);
    const high = k.texture(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, PW, PH, 0, gl.RG, gl.FLOAT, f);
    const near = k.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, a);
    gl.useProgram(lamp.p);
    gl.uniform1i(lamp.at("t"), 0);
    gl.uniform1i(lamp.at("ao"), 1);
    gl.uniform1f(lamp.at("k"), MARK.k);
    gl.uniform1f(lamp.at("eps"), MARK.eps);
    gl.uniform1f(lamp.at("paint"), 1);
    return [high, near];
  });
  const [uAt, uPower, uHeat, uOut] = [lamp.at("at"), lamp.at("power"), lamp.at("heat"), lamp.at("out_")];
  // the light is on a spring: how much of the name is there says where it rests, and each letter gives it a push
  const l = { at: 0, v: 0, heat: 0, time: -1 };
  return {
    draw: ({ fill, time, tilt, still }) => {
      const goal = REST * fill ** 0.6;
      if (still || l.time < 0) Object.assign(l, { at: goal, v: 0, heat: 0, time });
      for (let left = Math.min(0.1, Math.max(0, time - l.time)); left > 0; left -= 1 / 240) {
        const dt = Math.min(left, 1 / 240);
        l.v += ((goal - l.at) * 46 - l.v * 8.5) * dt; l.at += l.v * dt;
        const want = Math.min(1, Math.abs(l.v) * 2.4);
        l.heat += (want - l.heat) * (want > l.heat ? 14 : 2.4) * dt;
      }
      l.time = time;
      const moving = Math.abs(goal - l.at) > 0.0015 || Math.abs(l.v) > 0.004 || l.heat > 0.01;
      if (!moving) Object.assign(l, { at: goal, v: 0, heat: 0 });
      gl.useProgram(lamp.p);
      k.bind(maps);
      gl.uniform1f(uAt, l.at + Math.max(-0.9, Math.min(0.9, tilt)) * 0.5);
      gl.uniform1f(uPower, 0.55 + 0.45 * fill);
      gl.uniform1f(uHeat, l.heat);
      gl.uniform1f(uOut, fill);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return moving;
    },
    nudge: () => { l.v += l.at > REST ? -0.7 : 0.5; },
    dispose: k.dispose,
  };
}

export function blackWords(c: CanvasRenderingContext2D, d: Words, font: string) {
  const parts = (d.name.trim() || d.unnamed).split(/\s+/), L = parts.length > 1 ? [parts[0]!, parts.slice(1).join(" ")] : parts;
  c.textBaseline = "alphabetic"; c.textAlign = "left";
  c.font = `600 100px ${font}`; c.letterSpacing = "-4.5px";
  const size = Math.min(L.length > 1 ? 54 : 70, 26400 / Math.max(1, ...L.map((x) => c.measureText(x).width)));
  c.font = `600 ${size}px ${font}`; c.letterSpacing = `${-size * 0.045}px`; c.fillStyle = "#fff"; c.globalAlpha = d.name.trim() ? 1 : 0.3;
  const y = (i: number) => 46 + size * 0.71 + i * size * 0.97;
  L.forEach((x, i) => c.fillText(x, 18 - size * 0.05, y(i)));
  c.globalAlpha = 1;
  c.font = `500 15px ${font}`; c.letterSpacing = "-.2px"; c.fillStyle = "#a3a3a3";
  c.fillText([d.title.trim(), d.city.trim()].filter(Boolean).join(", "), 18, y(L.length - 1) + 27);
}
