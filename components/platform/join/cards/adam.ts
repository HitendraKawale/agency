// The Adam card: the two hands of the Creation as a depth camera sees them, near in red and far in violet, and the gap between
// their fingers, which the name closes. Before there is a name they are far off and apart; as it is typed they come forward out
// of the dark, the nearest parts first, and reach, and when it is whole they almost touch, and breathe.
//
// adam.webp is the hands as depth, a row each (Adam's above, God's below): how near each point is on the left, the silhouette on
// the right. The depth was read from a clay render of the model by Apple's Depth Pro 2 (public/platform/pass/CREDITS.md), and is
// drawn in the map that model is always shown in, Turbo. It is real depth, so the hands also shift against themselves as the
// card turns. The file is lossless: the colours are steep, and would show every ripple.
//
// Hands: "The Creation of Adam" by Loic Norgeot, CC BY 4.0,
// https://sketchfab.com/3d-models/the-creation-of-adam-4d1727c7b83e4e6284bbadb63dbb537e
import { PASS } from "@/lib/crew/pass";
import type { Words } from "./front";
import { bitmap, pause, type Art, type Kit } from "./gl";
import { printMark, printName } from "./words";

const { width: W, height: H } = PASS;

/* ---- where the hands are, in card units ---- */
const BOX = { w: 760, h: 380, pad: 228 } as const; // a hand's cell in the sheet and the room its glow gets round it, in its own units
const SCALE = 0.385; // card units in one of those
const TIPS = [[717, 233], [16, 57]] as const; // the end of each index finger, in its cell
const GAP = { x: 150, y: 232, apart: 46, near: 7, breath: 1.1 } as const; // the middle of the gap, and how wide it is
const TURN = { adam: [-0.2, -0.36], god: [-0.24, -0.175] } as const; // how each hand leans: apart, then reaching

const HANDS = `#version 300 es
precision highp float; uniform sampler2D tex; in vec2 uv; out vec4 o;
float at(vec2 c){ return texture(tex, c).r; }
void main(){ vec2 q = vec2(uv.x, uv.y) * .5; o = vec4(at(q), at(q + vec2(.5, 0.)), at(q + vec2(0., .5)), at(q + vec2(.5))); }`;
// the silhouettes with room round them, for blurring
const ROOM = `#version 300 es
precision highp float; uniform sampler2D tex; in vec2 uv; out vec4 o;
void main(){ vec2 box = vec2(${BOX.w}., ${BOX.h}.), q = (uv * (box + ${BOX.pad * 2}.) - ${BOX.pad}.) / box;
  vec4 c = texture(tex, q); float on = step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.); o = vec4(c.r * c.g, c.g, c.b * c.a, c.a) * on; }`;

const PICTURE = `#version 300 es
precision highp float;
uniform sampler2D S, B1, B2, B3, B4; uniform float reach, t, tilt; uniform vec4 tips; uniform vec2 turn; in vec2 uv; out vec4 o;
const vec2 BOX = vec2(${BOX.w}., ${BOX.h}.);
const float PAD = ${BOX.pad}.;
// Turbo, far to near: Anton Mikhailov's polynomial for it (Google, Apache 2.0)
vec3 turbo(float x){ x = clamp(x, 0., 1.);
  vec4 v4 = vec4(1., x, x * x, x * x * x); vec2 v2 = v4.zw * v4.z;
  return clamp(vec3(
    dot(v4, vec4(.13572138, 4.61539260, -42.66032258, 132.13108234)) + dot(v2, vec2(-152.94239396, 59.28637943)),
    dot(v4, vec4(.09140261, 2.19418839, 4.84296658, -14.18503333)) + dot(v2, vec2(4.27729857, 2.82956604)),
    dot(v4, vec4(.10667330, 12.64194608, -60.58204836, 110.36276771)) + dot(v2, vec2(-89.90310912, 27.34824973))), 0., 1.); }
// one hand at p: how near its surface is there, its silhouette, and the room round it
struct Hand { float near, on, round_; };
Hand hand(vec2 p, vec2 tip, float turned, vec2 end, bool god){
  float c = cos(turned), s = sin(turned);
  vec2 d = (p - tip) / ${SCALE}, q = vec2(c * d.x + s * d.y, -s * d.x + c * d.y) + end;
  // what is near moves further across than what is far as the card turns
  vec2 slide = vec2(c, -s) * tilt * 46.;
  vec2 u0 = q / BOX; vec4 first = texture(S, clamp(u0, 0., 1.));
  vec2 u = (q - slide * ((god ? first.b : first.r) - .5)) / BOX;
  vec4 m = texture(S, u); vec2 a = god ? m.ba : m.rg;
  a.y *= step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.);
  vec2 w = (q + PAD) / (BOX + 2. * PAD);
  vec4 b3 = texture(B3, w), b4 = texture(B4, w);
  return Hand(a.x, a.y, god ? mix(b3.a, b4.a, .6) : mix(b3.g, b4.g, .6)); }
void main(){
  vec2 p = vec2(uv.x * ${W}., (1. - uv.y) * ${H}.);
  Hand A = hand(p, tips.xy, turn.x, vec2(${TIPS[0].join(".,")}.), false), G = hand(p, tips.zw, turn.y, vec2(${TIPS[1].join(".,")}.), true);
  // the far field, and the ground coming up towards you at the foot
  float y = p.y / ${H}.;
  float far = .004 + .125 * smoothstep(.56, 1.06, y + .02 * sin(p.x / 70. + t * .25));
  // the air round the hands is a little nearer than the dark behind them
  far += (.075 * max(A.round_, G.round_)) * smoothstep(0., .7, reach);
  vec3 col = turbo(far);
  for (int i = 0; i < 2; i++) {
    Hand h; if (i == 0) h = G; else h = A;
    // each comes forward, its nearest parts first, and then drifts a breath nearer and further
    float come = smoothstep(0., 1., reach * 1.7 - (1. - h.near) * .7);
    float breath = .018 * sin(t * .8 + float(i) * .9);
    float value = mix(.07 + .09 * h.near, .30 + .655 * pow(h.near, .92) + breath, come);
    col = mix(col, turbo(value), smoothstep(.2, .8, h.on));
  }
  // still, so it never shimmers: it only keeps slow fades from stepping
  col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  o = vec4(col, 1.);
}`;

export async function adamArt(k: Kit, hands: string): Promise<Art | null> {
  const { gl, run } = k;
  const [unpack, room, paint, blur, picture] = await Promise.all([k.program(HANDS), k.program(ROOM), k.program(PICTURE), k.blurrer(), bitmap(hands)]);
  if (!unpack || !room || !paint || !blur) return null;
  const sheet = run(() => {
    gl.activeTexture(gl.TEXTURE0);
    const t = k.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    picture.close();
    return t;
  });
  await pause();
  const maps = run(() => {
    // rows run downwards in all of these, as they do in the sheet
    const sharp = k.target(1152, 576);
    gl.useProgram(unpack.p);
    k.pass(sharp, sheet);
    k.bind([sharp.t]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const [w, h] = [(BOX.w + BOX.pad * 2) / 2, (BOX.h + BOX.pad * 2) / 2];
    const wide = k.target(w, h);
    gl.useProgram(room.p);
    k.pass(wide, sharp.t);
    const made = [sharp.t];
    let last = wide;
    for (const by of [1, 2, 4, 8]) {
      last = blur(last.t, Math.round(w / by), Math.round(h / by));
      // the small ones are smoothed back up, or they would show as squares
      made.push(by > 2 ? blur(last.t, w / 2, h / 2).t : last.t);
    }
    gl.useProgram(paint.p);
    ["S", "B1", "B2", "B3", "B4"].forEach((n, i) => gl.uniform1i(paint.at(n), i));
    return made;
  });
  const [uReach, uTime, uTilt, uTips, uTurn] = ["reach", "t", "tilt", "tips", "turn"].map(paint.at);
  // the hands are heavy: they follow the name on a spring, and can be called back at any moment
  const s = { at: 0, v: 0, time: -1 };
  return {
    draw: ({ fill, time, tilt, still }) => {
      if (still) Object.assign(s, { at: fill, v: 0, time });
      else if (s.time < 0) s.time = time;
      for (let left = Math.min(0.1, Math.max(0, time - s.time)); left > 0; left -= 1 / 240) {
        const dt = Math.min(left, 1 / 240);
        s.v += ((fill - s.at) * 22 - s.v * 8.6) * dt;
        s.at += s.v * dt;
      }
      s.time = time;
      const r = Math.max(0, Math.min(1.02, s.at));
      const t = still ? 2 : time;
      const gap = GAP.apart + (GAP.near - GAP.apart) * r + GAP.breath * Math.sin(t * 0.8) * r;
      const lean = (from: readonly [number, number]) => from[0] + (from[1] - from[0]) * r;
      gl.useProgram(paint.p);
      k.bind(maps);
      gl.uniform1f(uReach!, r);
      gl.uniform1f(uTime!, t);
      gl.uniform1f(uTilt!, tilt);
      gl.uniform4f(uTips!, GAP.x - gap / 2, GAP.y + 2 + 9 * (1 - r), GAP.x + gap / 2, GAP.y - 2 - 9 * (1 - r));
      gl.uniform2f(uTurn!, lean(TURN.adam), lean(TURN.god));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    // they start apart and come together
    begin: () => void Object.assign(s, { at: 0, v: 0, time: -1 }),
    dispose: k.dispose,
  };
}

/* ---- the print ---- */

export function adamWords(c: CanvasRenderingContext2D, d: Words, font: string) {
  printName(c, d, font, { name: "#fff", role: "#fff" });
  printMark(c, "#fff");
}
