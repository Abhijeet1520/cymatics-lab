import type { Mode } from "../math/modes";
import { mulberry32 } from "../math/modes";

/** Texture edge. 256 × 256 = 65,536 particle slots. */
export const TEX_SIZE = 256;
export const CAPACITY = TEX_SIZE * TEX_SIZE;

const VERT_FULLSCREEN = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FIELD_GLSL = /* glsl */ `
precision highp float;
#define PI 3.141592653589793

uniform vec2 uModeA;
uniform vec2 uModeB;
uniform vec2 uModeC;
uniform float uAmpA;
uniform float uAmpB;
uniform float uAmpC;

float modeW(vec2 mn, vec2 p) {
  float m = mn.x;
  float n = mn.y;
  return cos(n * PI * p.x) * cos(m * PI * p.y) - cos(m * PI * p.x) * cos(n * PI * p.y);
}

vec2 modeG(vec2 mn, vec2 p) {
  float m = mn.x;
  float n = mn.y;
  float sx = sin(n * PI * p.x);
  float cx = cos(n * PI * p.x);
  float sy = sin(m * PI * p.y);
  float cy = cos(m * PI * p.y);
  float sX = sin(m * PI * p.x);
  float cX = cos(m * PI * p.x);
  float sY = sin(n * PI * p.y);
  float cY = cos(n * PI * p.y);
  return vec2(
    -n * PI * sx * cy + m * PI * sX * cY,
    -m * PI * cx * sy + n * PI * cX * sY
  );
}

void field(vec2 p, out float w, out vec2 g) {
  w = uAmpA * modeW(uModeA, p) + uAmpB * modeW(uModeB, p) + uAmpC * modeW(uModeC, p);
  g = uAmpA * modeG(uModeA, p) + uAmpB * modeG(uModeB, p) + uAmpC * modeG(uModeC, p);
}
`;

const SIM_FRAG = /* glsl */ `#version 300 es
${FIELD_GLSL}

uniform sampler2D uState;
uniform float uStep;
uniform float uJitter;
uniform float uFrame;

out vec4 outColor;

float hash(vec2 v) {
  vec3 p3 = fract(vec3(v.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 state = texelFetch(uState, ij, 0);
  vec2 p = state.xy;

  float w;
  vec2 g;
  field(p, w, g);

  // Descend |w|: move along -sign(w)·∇w, saturating where the field is steep.
  // Close to the nodal line the drive loses its grip, so the sand stops
  // travelling and only the residual jitter moves it along the line. Without
  // this the flow compresses every basin into a few bright knots.
  float grip = smoothstep(0.0, 0.018, abs(w));
  vec2 dir = -g * (w < 0.0 ? -1.0 : 1.0) * grip;
  float speed = uStep / (1.0 + 0.22 * length(g));
  vec2 next = p + dir * speed;

  float seed = float(ij.x) + float(ij.y) * 257.0;
  vec2 r = vec2(hash(vec2(seed, uFrame)), hash(vec2(seed + 91.7, uFrame + 13.1))) - 0.5;
  // Once the sand is on the line, the drive stops pushing; what remains is a
  // random walk along it, which is what spreads the grains into a line
  // instead of a knot.
  float near = 1.0 - smoothstep(0.0, 0.10, abs(w));
  next += r * uJitter * (1.0 + 3.5 * near);

  next = clamp(next, vec2(0.002), vec2(0.998));
  outColor = vec4(next, state.z, state.w);
}`;

const NODAL_FRAG = /* glsl */ `#version 300 es
${FIELD_GLSL}

uniform vec2 uResolution;
uniform float uWidth;

out vec4 outColor;

void main() {
  vec2 p = gl_FragCoord.xy / uResolution;
  float w;
  vec2 g;
  field(p, w, g);
  float d = abs(w);
  float line = 1.0 - smoothstep(0.0, uWidth, d);
  float shade = 0.012 * (1.0 - clamp(d, 0.0, 1.0));
  vec3 ink = vec3(0.20, 0.26, 0.30) * line + vec3(0.03, 0.04, 0.05) * shade;
  outColor = vec4(ink, 1.0);
}`;

const POINT_VERT = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform float uPointSize;
uniform float uDpr;
out float vEnergy;

void main() {
  ivec2 ij = ivec2(gl_VertexID % ${TEX_SIZE}, gl_VertexID / ${TEX_SIZE});
  vec4 state = texelFetch(uState, ij, 0);
  vec2 p = state.xy;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uPointSize * uDpr;
  vEnergy = state.z;
}`;

const POINT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in float vEnergy;
out vec4 outColor;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  float edge = smoothstep(0.25, 0.0, r);
  vec3 sand = mix(vec3(0.66, 0.64, 0.58), vec3(0.97, 0.95, 0.88), vEnergy);
  outColor = vec4(sand, edge * 0.72);
}`;

export interface FrameStats {
  readonly particles: number;
  readonly ms: number;
}

export interface LabCallbacks {
  readonly onQualityChange?: (particles: number) => void;
}

/** WebGL2 ping-pong particle simulation of sand settling on nodal lines. */
export class Lab {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly simProgram: WebGLProgram;
  private readonly nodalProgram: WebGLProgram;
  private readonly pointProgram: WebGLProgram;
  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly simUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly nodalUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly pointUniforms: Record<string, WebGLUniformLocation | null>;

  private state: [WebGLTexture, WebGLTexture];
  private fbo: [WebGLFramebuffer, WebGLFramebuffer];
  private ping = 0;
  private readBuffer: Float32Array | null = null;

  private m: [number, number, number] = [1, 7, 1];
  private n: [number, number, number] = [7, 1, 1];
  private amps: [number, number, number] = [1, 0, 0];

  particles = 60_000;
  private seedValue: number;
  stepSize = 0.0042;
  jitter = 0.0006;
  pointSize = 1.35;
  showNodalLines = true;
  nodalWidth = 0.009;
  level = 0;
  onsetBoost = 0;
  frameIndex = 0;
  paused = false;
  deterministic = false;

  private lastTime = 0;
  private slowFrames = 0;
  private readonly callbacks: LabCallbacks;

  constructor(canvas: HTMLCanvasElement, seed: number, callbacks: LabCallbacks = {}) {
    this.canvas = canvas;
    this.seedValue = seed;
    this.callbacks = callbacks;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (gl === null) throw new Error("WebGL2 is not available in this browser.");
    if (gl.getExtension("EXT_color_buffer_float") === null) {
      throw new Error("This browser cannot render to float textures (EXT_color_buffer_float).");
    }
    this.gl = gl;

    this.simProgram = this.compile(SIM_FRAG, "simulation");
    this.nodalProgram = this.compile(NODAL_FRAG, "nodal lines");
    this.pointProgram = this.compile(POINT_FRAG, "particles", POINT_VERT);

    this.simUniforms = this.uniforms(this.simProgram, [
      "uModeA", "uModeB", "uModeC", "uAmpA", "uAmpB", "uAmpC",
      "uState", "uStep", "uJitter", "uFrame",
    ]);
    this.nodalUniforms = this.uniforms(this.nodalProgram, [
      "uModeA", "uModeB", "uModeC", "uAmpA", "uAmpB", "uAmpC",
      "uWidth", "uResolution",
    ]);
    this.pointUniforms = this.uniforms(this.pointProgram, [
      "uState", "uPointSize", "uDpr",
    ]);

    this.emptyVao = this.require(gl.createVertexArray());

    this.state = [this.createStateTexture(), this.createStateTexture()];
    this.fbo = [
      this.createFramebuffer(this.state[0]),
      this.createFramebuffer(this.state[1]),
    ];
    this.reset(seed);
  }

  get currentSeed(): number {
    return this.seedValue;
  }

  /** Re-seed every particle. Same seed → same starting layout. */
  reset(seed = this.seedValue): void {
    this.seedValue = seed;
    const rand = mulberry32(seed);
    const data = new Float32Array(CAPACITY * 4);
    for (let i = 0; i < CAPACITY; i++) {
      data[i * 4] = 0.02 + rand() * 0.96;
      data[i * 4 + 1] = 0.02 + rand() * 0.96;
      data[i * 4 + 2] = rand();
      data[i * 4 + 3] = rand();
    }
    for (const texture of this.state) {
      this.upload(texture, data);
    }
    this.frameIndex = 0;
    this.ping = 0;
  }

  setModes(modes: readonly Mode[], weights: readonly number[]): void {
    for (let i = 0; i < 3; i++) {
      const mode = modes[i];
      this.m[i] = mode?.m ?? 1;
      this.n[i] = mode?.n ?? 1;
      this.amps[i] = weights[i] ?? 0;
    }
  }

  /** Advance the simulation by one fixed step and return the step time in ms. */
  step(): number {
    const gl = this.gl;
    const start = performance.now();
    const write = 1 - this.ping;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[write] as WebGLFramebuffer);
    gl.viewport(0, 0, TEX_SIZE, TEX_SIZE);
    // The simulation writes every texel; blending here would accumulate the
    // previous texture into the new one and drive the state to infinity.
    gl.disable(gl.BLEND);
    gl.useProgram(this.simProgram);
    gl.bindVertexArray(this.emptyVao);
    this.setFieldUniforms(this.simProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.state[this.ping] as WebGLTexture);
    gl.uniform1i(this.simUniforms.uState ?? null, 0);
    gl.uniform1f(this.simUniforms.uStep ?? null, this.stepSize);
    const boost = 1 + this.onsetBoost * 3.2;
    // Jitter scales with drive amplitude and with onset; reduced motion = none.
    const drive = 0.3 + 1.4 * this.level;
    gl.uniform1f(
      this.simUniforms.uJitter ?? null,
      this.deterministic ? 0 : this.jitter * drive * boost,
    );
    gl.uniform1f(this.simUniforms.uFrame ?? null, this.frameIndex % 4096);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.ping = write;
    this.frameIndex += 1;
    this.onsetBoost *= 0.9;
    if (this.onsetBoost < 0.01) this.onsetBoost = 0;
    return performance.now() - start;
  }

  /** Draw the current state to the canvas. */
  draw(): void {
    const gl = this.gl;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const pixelW = Math.max(1, Math.round(width * dpr));
    const pixelH = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pixelW, pixelH);
    gl.disable(gl.BLEND);
    gl.clearColor(0.031, 0.035, 0.043, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (this.showNodalLines) {
      gl.useProgram(this.nodalProgram);
      gl.bindVertexArray(this.emptyVao);
      this.setFieldUniforms(this.nodalProgram);
      gl.uniform1f(this.nodalUniforms.uWidth ?? null, this.nodalWidth);
      gl.uniform2f(this.nodalUniforms.uResolution ?? null, pixelW, pixelH);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.useProgram(this.pointProgram);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.state[this.ping] as WebGLTexture);
    gl.uniform1i(this.pointUniforms.uState ?? null, 0);
    gl.uniform1f(this.pointUniforms.uPointSize ?? null, this.pointSize);
    gl.uniform1f(this.pointUniforms.uDpr ?? null, dpr);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, this.particles);
  }

  /** One animation frame: step once and draw. */
  frame(level: number): FrameStats {
    const now = performance.now();
    const delta = this.lastTime === 0 ? 16.7 : now - this.lastTime;
    this.lastTime = now;
    this.level = level;
    if (!this.paused) {
      // Two passes per frame: the sand settles twice as fast for one extra
      // full-screen shader draw, which is cheap next to the point pass.
      this.step();
      this.step();
    }
    this.draw();

    // Adaptive quality: give back particles if frames are consistently slow.
    if (delta > 22 && this.particles > 20_000) {
      this.slowFrames += 1;
      if (this.slowFrames > 90) {
        this.particles = Math.round(this.particles * 0.75);
        this.slowFrames = 0;
        this.callbacks.onQualityChange?.(this.particles);
      }
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
    }
    return { particles: this.particles, ms: delta };
  }

  /** FNV-1a over the position texture. Equal hashes mean an identical frame. */
  hash(): number {
    const gl = this.gl;
    const size = CAPACITY * 4;
    if (this.readBuffer === null || this.readBuffer.length !== size) {
      this.readBuffer = new Float32Array(size);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[this.ping] as WebGLFramebuffer);
    gl.readPixels(0, 0, TEX_SIZE, TEX_SIZE, gl.RGBA, gl.FLOAT, this.readBuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const view = new Uint32Array(this.readBuffer.buffer, this.readBuffer.byteOffset, size);
    let hash = 0x811c9dc5;
    for (let i = 0; i < view.length; i++) {
      hash ^= view[i] as number;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  /** Copy of every particle position (x, y per particle). Diagnostics only. */
  positions(): Float32Array {
    const gl = this.gl;
    const size = CAPACITY * 4;
    if (this.readBuffer === null || this.readBuffer.length !== size) {
      this.readBuffer = new Float32Array(size);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[this.ping] as WebGLFramebuffer);
    gl.readPixels(0, 0, TEX_SIZE, TEX_SIZE, gl.RGBA, gl.FLOAT, this.readBuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Float32Array(this.particles * 2);
    for (let i = 0; i < this.particles; i++) {
      out[i * 2] = this.readBuffer[i * 4] as number;
      out[i * 2 + 1] = this.readBuffer[i * 4 + 1] as number;
    }
    return out;
  }

  /** Run n fixed steps without drawing. Used by the deterministic test. */
  stepMany(count: number): number {
    for (let i = 0; i < count; i++) this.step();
    return this.hash();
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.simProgram);
    gl.deleteProgram(this.nodalProgram);
    gl.deleteProgram(this.pointProgram);
    gl.deleteVertexArray(this.emptyVao);
    for (const texture of this.state) gl.deleteTexture(texture);
    for (const fbo of this.fbo) gl.deleteFramebuffer(fbo);
  }

  private setFieldUniforms(program: WebGLProgram): void {
    const u = program === this.simProgram ? this.simUniforms : this.nodalUniforms;
    const gl = this.gl;
    gl.uniform2f(u.uModeA ?? null, this.m[0], this.n[0]);
    gl.uniform2f(u.uModeB ?? null, this.m[1], this.n[1]);
    gl.uniform2f(u.uModeC ?? null, this.m[2], this.n[2]);
    gl.uniform1f(u.uAmpA ?? null, this.amps[0]);
    gl.uniform1f(u.uAmpB ?? null, this.amps[1]);
    gl.uniform1f(u.uAmpC ?? null, this.amps[2]);
  }

  private uniforms(
    program: WebGLProgram,
    names: readonly string[],
  ): Record<string, WebGLUniformLocation | null> {
    const out: Record<string, WebGLUniformLocation | null> = {};
    for (const name of names) out[name] = this.gl.getUniformLocation(program, name);
    return out;
  }

  private compile(
    fragmentSource: string,
    label: string,
    vertexSource = VERT_FULLSCREEN,
  ): WebGLProgram {
    const gl = this.gl;
    const vertex = this.shader(gl.VERTEX_SHADER, vertexSource, label);
    const fragment = this.shader(gl.FRAGMENT_SHADER, fragmentSource, label);
    const program = gl.createProgram();
    if (program === null) throw new Error(`${label}: could not create program`);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      throw new Error(`${label}: link failed — ${log ?? "unknown"}`);
    }
    return program;
  }

  private shader(type: number, source: string, label: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (shader === null) throw new Error(`${label}: could not create shader`);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`${label}: compile failed — ${log ?? "unknown"}`);
    }
    return shader;
  }

  private createStateTexture(): WebGLTexture {
    const gl = this.gl;
    const texture = this.require(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA32F, TEX_SIZE, TEX_SIZE, 0, gl.RGBA, gl.FLOAT, null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private createFramebuffer(texture: WebGLTexture): WebGLFramebuffer {
    const gl = this.gl;
    const fbo = this.require(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`float framebuffer incomplete (0x${status.toString(16)})`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fbo;
  }

  private upload(texture: WebGLTexture, data: Float32Array): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEX_SIZE, TEX_SIZE, 0, gl.RGBA, gl.FLOAT, data);
  }

  private require<T>(value: T | null): T {
    if (value === null) throw new Error("WebGL object allocation failed");
    return value;
  }
}
