// What the cards' pictures share. Each picture is a shader that draws into whatever WebGL2 context it is given: the badge's own
// (badge.ts), so a moving card never leaves the graphics card, or the one spare context that stills are made in (front.ts).

/** What a picture is drawn from. */
export type Moment = {
  /** how alive the card is, 0 to 1 */
  fill: number;
  /** seconds it has been seen for: going up a little each frame, and standing still while the page does */
  time: number;
  /** how far the badge has turned from facing you, in radians */
  tilt: number;
  /** settled at once: stills, which nothing will draw again */
  still: boolean;
  /**
   * Which way is down on the card's face, as the card feels it: the world's gravity less the card's own acceleration, in the
   * card's plane (x across, y up), in units of gravity. (0, -1) while it hangs still; it swings when the card swings, and
   * jolts when it is shaken. Only the badge knows it.
   */
  down?: { x: number; y: number };
};
export type Art = {
  /** Draw into the bound framebuffer, `w` by `h`. True while it would like to be drawn again. */
  draw: (m: Moment, w: number, h: number) => boolean;
  /** it has just been picked: start from the beginning */
  begin?: () => void;
  /** the name has changed by a letter */
  nudge?: () => void;
  /** where the pointer is on the card, -1..1 across and up, or null once it has left */
  point?: (at: { x: number; y: number } | null) => void;
  dispose: () => void;
};
export type Target = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number };

const FULL = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; uv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
// 13-tap gaussian, three texels wide, along `dir`
const BLUR = `#version 300 es
precision highp float; uniform sampler2D tex; uniform vec2 dir; in vec2 uv; out vec4 o;
void main(){ vec4 s = vec4(0.); float n = 0.; for (int i = -6; i <= 6; i++) { float x = float(i), w = exp(-x * x / 18.); s += texture(tex, uv + dir * x) * w; n += w; } o = s / n; }`;

/** The site's cyclic spectrum: blue, pale blue, mint, yellow, red, back to blue. */
export const RAMP = `vec3 ramp(float u){ u = fract(u) * 5.;
  vec3 c0 = vec3(.094,.416,.867), c1 = vec3(.608,.749,.827), c2 = vec3(.525,.851,.651), c3 = vec3(.965,.855,.459), c4 = vec3(.843,.184,.129);
  float f = fract(u); f = f * f * (3. - 2. * f);
  return u < 1. ? mix(c0, c1, f) : u < 2. ? mix(c1, c2, f) : u < 3. ? mix(c2, c3, f) : u < 4. ? mix(c3, c4, f) : mix(c4, c0, f); }`;

export const pause = (ms = 0) => new Promise<void>((go) => setTimeout(go, ms));

export type Kit = ReturnType<typeof kit>;
/** Everything made through a kit is deleted with it. `after` runs when raw calls are done, for whoever else draws in this context. */
export function kit(gl: WebGL2RenderingContext, after: () => void = () => {}) {
  const undo: (() => void)[] = [];
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const vao = gl.createVertexArray();
  undo.push(() => gl.deleteVertexArray(vao));
  /** Every raw call goes through here: it sets the few things a full-screen pass relies on. */
  const run = <T>(f: () => T): T => {
    gl.bindVertexArray(vao);
    for (const off of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(off);
    gl.colorMask(true, true, true, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    try {
      return f();
    } finally {
      gl.bindVertexArray(null);
      after();
    }
  };
  /** Compile without holding the page up, where the browser can do that. */
  const program = async (frag: string): Promise<{ p: WebGLProgram; at: (name: string) => WebGLUniformLocation | null } | null> => {
    const p = gl.createProgram();
    const shaders = ([[gl.VERTEX_SHADER, FULL], [gl.FRAGMENT_SHADER, frag]] as const).map(([kind, text]) => {
      const s = gl.createShader(kind);
      if (s) {
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
      }
      return s;
    });
    gl.linkProgram(p);
    undo.push(() => gl.deleteProgram(p));
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)) await pause(8);
    const good = gl.getProgramParameter(p, gl.LINK_STATUS) as boolean;
    if (!good && process.env.NODE_ENV !== "production") console.error(shaders.map((s) => s && gl.getShaderInfoLog(s)).join("\n"));
    for (const s of shaders) gl.deleteShader(s);
    return good ? { p, at: (name) => gl.getUniformLocation(p, name) } : null;
  };
  const texture = (filter: number = gl.LINEAR) => {
    const t = gl.createTexture();
    undo.push(() => gl.deleteTexture(t));
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (w: number, h: number): Target => {
    gl.activeTexture(gl.TEXTURE0);
    const t = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer();
    undo.push(() => gl.deleteFramebuffer(f));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  /** Textures onto the units 0, 1, 2… in order. */
  const bind = (list: WebGLTexture[]) =>
    list.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
  /** One pass of the program in use into a target. */
  const pass = (to: Target, from: WebGLTexture) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, to.w, to.h);
    bind([from]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return {
    gl, run, program, texture, target, bind, pass,
    blurrer: async () => {
      const b = await program(BLUR);
      if (!b) return null;
      const dir = b.at("dir");
      /** `from` blurred into a new target; `tall` draws the blur out downwards */
      return (from: WebGLTexture, w: number, h: number, tall = 1) => {
        const [half, whole] = [target(w, h), target(w, h)];
        gl.useProgram(b.p);
        gl.uniform2f(dir, 1 / w, 0);
        pass(half, from);
        gl.uniform2f(dir, 0, tall / h);
        pass(whole, half.t);
        return whole;
      };
    },
    dispose: () => undo.splice(0).forEach((f) => f()),
  };
}

/** A picture ready to upload. From a file it is decoded away from the page; from an <img> the page would stop for it. */
export async function bitmap(file: string) {
  const got = await fetch(file);
  if (!got.ok) throw new Error(`${file}: ${got.status}`);
  return createImageBitmap(await got.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
