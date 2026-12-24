// The Black card. A true black card with the BI mark raised out of it in black lacquer: you see it because light crosses it.
// Typing pulls a long studio light across the relief, edged in our heat while it moves; at rest it cools to plain white.
//
import { heat, PASS } from "@/lib/crew/pass";
import { BI } from "@/lib/mark/bi-icon";

const { width: W, height: H } = PASS;
const S = 4, PW = W * S, PH = H * S;
/** Where the mark sits on the card, how high it stands, and how round its rim is. */
const MARK = { x: 18, y: 198, w: 264, k: 0.36, eps: 1.5 };

/**
 * The mark's height. Each letter is a film stretched over its own outline and blown up (Poisson, coarse to fine), so the
 * outline is exactly the mark's and only the top is round. Two numbers a pixel: the film, and how much of it is mark.
 */
function solve() {
  let u: Float32Array | null = null, pw = 0;
  let mask!: Uint8ClampedArray;
  for (const div of [16, 8, 4, 2, 1]) {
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
    for (let n = 0; n < (div > 4 ? 120 : div > 1 ? 24 : 8); n++) for (let q = 0; q < len; q++) { const i = list[n & 1 ? len - 1 - q : q]!; v[i] = v[i]! + om * ((v[i - 1]! + v[i + 1]! + v[i - w]! + v[i + w]! + f) / 4 - v[i]!); }
    u = v; pw = w;
  }
  const out = new Float32Array(PW * PH * 2);
  for (let i = 0; i < PW * PH; i++) { out[i * 2] = u![i]!; out[i * 2 + 1] = mask[i * 4 + 3]! / 255; }
  return out;
}

let solved: Float32Array | undefined;
const field = () => (solved ??= solve());

const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAT = heat.map((h) => `vec3(${[1, 3, 5].map((i) => ((parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2).toFixed(4)).join()})`).join();
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D t; uniform sampler2D ao; uniform float at, power, heat, paint, k, eps; out vec4 o;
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
  ground*=mix(1.,.1,a);
  vec3 col=mix(vec3(ground),L*paint+.00006,m);
  col=1.-exp(-col*1.5);
  col=pow(col,vec3(1./2.2));
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  o=vec4(col+(n-.5)/255.,1.);
}`;
type Uniform = "at" | "power" | "heat" | "paint";
type Lamp = { canvas: HTMLCanvasElement; g: WebGL2RenderingContext; set: (u: Uniform, v: number) => void };
let lamp: Lamp | null | undefined; // null where there is no WebGL2

function light(): Lamp | null {
  const canvas = document.createElement("canvas");
  canvas.width = PW;
  canvas.height = PH;
  const g = canvas.getContext("webgl2", { antialias: false, alpha: false });
  const program = g?.createProgram();
  if (!g || !program) return null;
  for (const [type, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]] as const) {
    const s = g.createShader(type);
    if (!s) return null;
    g.shaderSource(s, src);
    g.compileShader(s);
    g.attachShader(program, s);
  }
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return null;
  g.useProgram(program);
  const f = field();
  const texture = (unit: number, filter: number, inner: number, w: number, h: number, format: number, data: Float32Array) => {
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    g.texImage2D(g.TEXTURE_2D, 0, inner, w, h, 0, format, g.FLOAT, data);
    for (const q of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, q, filter);
    for (const q of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, q, g.CLAMP_TO_EDGE);
  };
  texture(0, g.NEAREST, g.RG32F, PW, PH, g.RG, f);
  // the ground is darkest close to the relief
  const [w, h] = [75, 106];
  let a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = f[((y * 16 + 8) * PW + x * 16 + 8) * 2 + 1]!;
  for (let n = 0; n < 10; n++) {
    const b = a.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) b[y * w + x] = (a[y * w + x - 1]! + a[y * w + x + 1]! + a[(y - 1) * w + x]! + a[(y + 1) * w + x]!) / 4;
    a = b;
  }
  texture(1, g.LINEAR, g.R16F, w, h, g.RED, a);
  const at = (n: string) => g.getUniformLocation(program, n);
  g.uniform1i(at("t"), 0);
  g.uniform1i(at("ao"), 1);
  g.uniform1f(at("k"), MARK.k);
  g.uniform1f(at("eps"), MARK.eps);
  const spots = { at: at("at"), power: at("power"), heat: at("heat"), paint: at("paint") };
  canvas.addEventListener("webglcontextlost", () => { lamp = undefined; });
  return { canvas, g, set: (u, v) => g.uniform1f(spots[u], v) };
}
/** Works the relief out ahead of the first draw (about 0.2s, once a page). Call it when the page is idle. */
export const warmBlack = () => { lamp ??= lamp === null ? null : light(); return lamp; };

function relief(at: number, power: number, heat: number, paint: number): HTMLCanvasElement | null {
  const l = warmBlack();
  if (!l) return null;
  l.set("at", at);
  l.set("power", power);
  l.set("heat", heat);
  l.set("paint", paint);
  l.g.drawArrays(l.g.TRIANGLES, 0, 3);
  return l.canvas;
}

const REST = 0.6;
type Light = { at: number; v: number; heat: number; time: number; name: string };
const lights = new WeakMap<HTMLCanvasElement, Light>();

export type BlackCard = {
  name: string;
  title: string;
  city: string;
  /** how much of the name is there, 0 to 1; ease it, as badge.ts does */
  fill: number;
  /** seconds, always going up */
  time: number;
  /** settled at once: reduced motion, and pictures of the card */
  still?: boolean;
  /** how far the badge has turned from facing you, in radians: the light crosses the relief with it */
  tilt?: number;
  /** stands dimly where the name will go */
  unnamed: string;
  /** the settled card without its words: drawn for a still, and where there is no WebGL2 */
  picture?: CanvasImageSource;
  /** the CSS family, for next/font */
  font?: string;
};
/** Draws the front on a 1200 x 1696 canvas. True while the light is still moving. */
export function drawBlack(cv: HTMLCanvasElement, d: BlackCard): boolean {
  let l = lights.get(cv);
  const goal = REST * d.fill ** 0.6;
  if (!l || d.still) lights.set(cv, (l = { at: goal, v: 0, heat: 0, time: d.time, name: d.name }));
  if (l.name !== d.name) { l.name = d.name; l.v += d.fill > 0.97 && l.at > goal ? -0.7 : 0.5; l.time = Math.max(l.time, d.time - 0.02); }
  for (let left = Math.min(0.1, Math.max(0, d.time - l.time)); left > 0; left -= 1 / 240) {
    const dt = Math.min(left, 1 / 240);
    l.v += ((goal - l.at) * 46 - l.v * 8.5) * dt; l.at += l.v * dt;
    const want = Math.min(1, Math.abs(l.v) * 2.4);
    l.heat += (want - l.heat) * (want > l.heat ? 14 : 2.4) * dt;
  }
  l.time = d.time;
  const moving = Math.abs(goal - l.at) > 0.0015 || Math.abs(l.v) > 0.004 || l.heat > 0.01;
  if (!moving) Object.assign(l, { at: goal, v: 0, heat: 0 });
  const c = cv.getContext("2d");
  if (!c) return false;
  c.setTransform(1, 0, 0, 1, 0, 0);
  const turned = Math.max(-0.9, Math.min(0.9, d.tilt ?? 0));
  const made = d.still && d.picture && d.fill >= 1 ? null : relief(l.at + turned * 0.5, 0.55 + 0.45 * d.fill, l.heat, 1);
  c.fillStyle = "#080808";
  c.fillRect(0, 0, PW, PH);
  const under = made ?? d.picture;
  if (under) c.drawImage(under, 0, 0, PW, PH);
  c.setTransform(S, 0, 0, S, 0, 0);
  words(c, d);
  return moving;
}
function words(c: CanvasRenderingContext2D, d: BlackCard) {
  const font = d.font ?? "Geist, sans-serif";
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
