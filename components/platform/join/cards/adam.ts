// The Adam card: the rare one. Every other card is black with our colours held in; this one is all colour with BLANK printed on
// it in black. The picture is the two hands of the poster (public/reel/poster-gods-image.webp), and the gap between their
// fingers is what the name closes: before there is one they are apart and pale, as it is typed the heat runs down both arms
// and they reach, and when it is whole they almost touch, and breathe.
//
// adam.webp is the hands as clay, a row each (Adam's above, God's below): shading on the left, silhouette on the right. The
// model is coarse, so its mesh was subdivided three times (Loop) first and the outline is round. The shading is
// smoothed inside it and the file is lossless: the colours below are steep, and show every ripple. The colour is made here.
//
// Hands: "The Creation of Adam" by Loic Norgeot, CC BY 4.0,
// https://sketchfab.com/3d-models/the-creation-of-adam-4d1727c7b83e4e6284bbadb63dbb537e
import { PASS } from "@/lib/crew/pass";
import { wordmark } from "@/lib/mark/wordmark";
import type { Words } from "./front";
import { bitmap, pause, RAMP, type Art, type Kit } from "./gl";

const { width: W, height: H } = PASS;

/* ---- where the hands are, in card units ---- */
const BOX = { w: 760, h: 380, pad: 228 } as const; // a hand's cell in the sheet and the room its glow gets round it, in its own units
const SCALE = 0.385; // card units in one of those
const TIPS = [[717, 233], [16, 57]] as const; // the end of each index finger, in its cell
const GAP = { x: 150, y: 230, apart: 44, near: 6.5, breath: 1.1 } as const; // the middle of the gap, and how wide it is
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
${RAMP}
const vec2 BOX = vec2(${BOX.w}., ${BOX.h}.);
const float PAD = ${BOX.pad}.;
// one hand at p: r its shading, g its silhouette, b how deep inside it, a the glow round it
struct Hand { float shade, on, rim, deep, glow, along; };
Hand hand(vec2 p, vec2 tip, float turned, vec2 end, bool god){
  float c = cos(turned), s = sin(turned);
  vec2 d = (p - tip) / ${SCALE}, q = vec2(c * d.x + s * d.y, -s * d.x + c * d.y) + end;
  vec2 u = q / BOX, w = (q + PAD) / (BOX + 2. * PAD);
  vec4 sharp = texture(S, u); vec2 a = god ? sharp.ba : sharp.rg;
  a.y *= step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.);
  vec4 b1 = texture(B1, w), b2 = texture(B2, w), b3 = texture(B3, w), b4 = texture(B4, w);
  float along = length(d) * ${SCALE};
  if (god) return Hand(a.x, a.y, b1.a, b2.a, mix(b3.a, b4.a, .4), along);
  return Hand(a.x, a.y, b1.g, b2.g, mix(b3.g, b4.g, .4), along); }
void main(){
  vec2 p = vec2(uv.x * ${W}., (1. - uv.y) * ${H}.);
  Hand A = hand(p, tips.xy, turn.x, vec2(${TIPS[0].join(".,")}.), false), G = hand(p, tips.zw, turn.y, vec2(${TIPS[1].join(".,")}.), true);
  // foil: turning the card slides its colours along
  float foil = tilt * .24;
  float y = p.y / ${H}. + .07 * sin(p.x / 95. + t * .23) + .05 * (p.x / ${W}. - .5) + foil * .9;

  // the ground: soft blue, mint, and violet at the foot. Always light enough for black print
  vec3 blue = vec3(.50, .70, .955), mint = vec3(.56, .87, .74), violet = vec3(.66, .58, .87);
  vec3 ground = mix(blue, mint, smoothstep(.16, .52, y));
  ground = mix(ground, violet, smoothstep(.62, .98, y));
  vec3 quiet = mix(vec3(.72, .79, .885), vec3(.70, .73, .84), smoothstep(.1, 1., y));

  // the heat comes down each arm to the fingertip; it takes the lit side first
  float front = mix(178., -30., reach);
  float hotA = smoothstep(front - 9., front + 9., A.along + 46. * (A.shade - .45)), hotG = smoothstep(front - 9., front + 9., G.along + 46. * (G.shade - .45));
  float warmA = smoothstep(front - 34., front + 34., A.along), warmG = smoothstep(front - 34., front + 34., G.along);
  vec3 col = mix(quiet, ground, smoothstep(0., .75, reach));

  // round the hands the air is hot: red against the skin, yellow further out
  float gA = A.glow * warmA, gG = G.glow * warmG, glow = 1. - (1. - gA) * (1. - gG);
  float breath = sin(t * .8);
  float near = length((p - vec2(${GAP.x}., ${GAP.y}.)) * vec2(1., 1.15));
  // the gap itself is light, not red: that is where the picture is empty
  float spark = smoothstep(.6, 1., reach) * exp(-near * near / (560. + 90. * breath));
  float value = mix(mix(.58, .82, smoothstep(.2, .62, glow + .025 * breath)), .61, smoothstep(.1, .8, spark));
  col = mix(col, ramp(value + foil * .15), max(smoothstep(.02, .42, glow), spark) * .97);

  // the hands: red and blue where the light falls, through mint to yellow in the shade
  float flowA = .035 * sin(A.along / 26. + t * .8), flowG = .035 * sin(G.along / 26. + t * .8);
  for (int i = 0; i < 2; i++) {
    Hand h; float hot, flow; if (i == 0) { h = G; hot = hotG; flow = flowG; } else { h = A; hot = hotA; flow = flowA; }
    float dark = 1. - smoothstep(.17, .74, h.shade);
    float v = -.075 + .40 * dark + .16 * smoothstep(.55, 1., h.deep) - .05 * smoothstep(.9, .5, h.rim) * (1. - dark) + flow + foil;
    vec3 lit = ramp(v), cold = mix(vec3(.36, .52, .80), vec3(.80, .87, .95), smoothstep(-.1, 1., 1. - dark) * .55 + .45 * smoothstep(.5, 1., h.rim) * dark);
    col = mix(col, mix(cold, lit, hot), h.on);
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

/* ---- the print: black, over everything ---- */

export function adamWords(c: CanvasRenderingContext2D, d: Words, font: string) {
  const parts = (d.name.trim() || d.unnamed).split(/\s+/);
  const lines = parts.length > 1 ? [parts[0]!, parts.slice(1).join(" ")] : parts;
  c.fillStyle = "#000";
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  // the name sits exactly where the Black card has it
  c.font = `600 100px ${font}`;
  c.letterSpacing = "-4.5px";
  const size = Math.min(lines.length > 1 ? 54 : 70, 26400 / Math.max(1, ...lines.map((x) => c.measureText(x).width)));
  c.font = `600 ${size}px ${font}`;
  c.letterSpacing = `${-size * 0.045}px`;
  c.globalAlpha = d.name.trim() ? 1 : 0.34;
  const y = (i: number) => 46 + size * 0.71 + i * size * 0.97;
  lines.forEach((x, i) => c.fillText(x, 18 - size * 0.05, y(i)));
  c.globalAlpha = 1;
  c.font = `500 15px ${font}`;
  c.letterSpacing = "-.2px";
  c.fillText([d.title.trim(), d.city.trim()].filter(Boolean).join(", "), 18, y(lines.length - 1) + 27);
  c.save();
  const z = (W - 36) / wordmark.width;
  c.translate(18, H - 18 - wordmark.height * z);
  c.scale(z, z);
  c.fill(new Path2D(wordmark.path), "evenodd");
  c.restore();
}
