import { defaultMask, effectEase, findCatalogItem, motionReach, pieceState, steady } from "@jamcut/core";
import type { TextAtlas } from "./textPaint.js";
import type { AdjustmentLayer, CaptionLayer, EffectEasing, TextLayer, DrawLayer, GroupLayer, Mask, MediaLayer, ResolvedColor, ResolvedEffect, Scene, SceneLayer, TransitionLayer } from "@jamcut/core";
import {
  BLEND_FS,
  BLEND_MODES,
  BLUR_FS,
  COLOR_FS,
  COPY_FS,
  EFFECT_TYPES,
  FULLSCREEN_VS,
  GLOW_ADD,
  HDR_FS,
  LAYER_FS,
  LAYER_VS,
  PIECES_FS,
  PIECES_PER_DRAW,
  PIECES_VS,
  CUTOUT_CENTER,
  CUTOUT_HOLE,
  CUTOUT_MOVED_MASK,
  ECHOES,
  SUBJECT_FS,
  SUBJECT_TYPES,
  cutoutShader,
  TRANSITION_TYPES,
  effectShader,
  transitionShader,
} from "./shaders.js";
import { piecesKey, rasterCaption, rasterKey, rasterPieces, shownCharacters, rasterShape, rasterSticker, rasterText, type Raster } from "./raster.js";

export interface TextureInfo {
  tex: WebGLTexture;
  width: number;
  height: number;
}

export interface LutTexture {
  tex: WebGLTexture;
  size: number;
}

/** Supplies decoded media and LUTs for a scene. Returning null skips the layer with a warning. */
export interface SceneResources {
  media(layer: MediaLayer): TextureInfo | null;
  lut(ref: { id: string; cubePath?: string }): LutTexture | null;
  /** The clip at another moment (one of MediaLayer.sourceFrames); null when a slow preview left it out. */
  frame?(layer: MediaLayer, offset: number): TextureInfo | null;
  /** The subject mask frame for one subject effect of a layer (red channel = subject). */
  mask?(layer: MediaLayer, instanceId: string, offset?: number): TextureInfo | null;
}

interface Target extends TextureInfo {
  fbo: WebGLFramebuffer;
}

class Program {
  readonly program: WebGLProgram;
  private locations = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string, name: string) {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader ${name} failed to compile: ${message}`);
      }
      return sh;
    };
    const p = gl.createProgram()!;
    const shaders: WebGLShader[] = [];
    try {
      shaders.push(compile(gl.VERTEX_SHADER, vs));
      shaders.push(compile(gl.FRAGMENT_SHADER, fs));
      for (const shader of shaders) gl.attachShader(p, shader);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program ${name} failed to link: ${gl.getProgramInfoLog(p)}`);
      for (const shader of shaders) gl.detachShader(p, shader);
    } catch (error) {
      gl.deleteProgram(p);
      throw error;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
    this.program = p;
  }

  loc(name: string) {
    if (!this.locations.has(name)) this.locations.set(name, this.gl.getUniformLocation(this.program, name));
    return this.locations.get(name)!;
  }
}

function hexToRgba(hex: string): [number, number, number, number] {
  const h = hex.replace("#", "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 1];
}

/** Monotone cubic interpolation of curve control points into 256 samples. */
export function sampleCurve(points: { x: number; y: number }[]): Float32Array {
  const pts = [...points].sort((a, b) => a.x - b.x);
  const n = pts.length;
  const out = new Float32Array(256);
  const d: number[] = [];
  const m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1].y - pts[i].y) / Math.max(1e-6, pts[i + 1].x - pts[i].x));
  m[0] = d[0] ?? 0;
  m[n - 1] = d[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) m[i] = m[i + 1] = 0;
    else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
  }
  for (let k = 0; k < 256; k++) {
    const x = k / 255;
    if (x <= pts[0].x) out[k] = pts[0].y;
    else if (x >= pts[n - 1].x) out[k] = pts[n - 1].y;
    else {
      let i = 0;
      while (i < n - 2 && x > pts[i + 1].x) i++;
      const h = pts[i + 1].x - pts[i].x;
      const t = (x - pts[i].x) / h;
      const t2 = t * t;
      const t3 = t2 * t;
      out[k] = (2 * t3 - 3 * t2 + 1) * pts[i].y + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * pts[i + 1].y + (t3 - t2) * h * m[i + 1];
    }
    out[k] = Math.min(1, Math.max(0, out[k]));
  }
  return out;
}

function hueToRgb(hue: number): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const rgb = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  return [rgb[0] - mean, rgb[1] - mean, rgb[2] - mean];
}

const GRADE_ORDER = ["exposure", "brightness", "contrast", "highlights", "shadows", "whites", "blacks", "temperature", "tint", "vibrance", "saturation", "clarity", "fade"] as const;
const HSL_ORDER = ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"] as const;
const MASK_TYPES: Record<string, number> = { none: 0, rectangle: 1, ellipse: 2, line: 3, shutter: 4 };

/** A transition's settings as shader numbers: what was set, else the catalog's default. */
function transitionUniforms(layer: TransitionLayer): [number, number, number, number] {
  const settings = findCatalogItem("transitions", layer.type)?.settings;
  const get = (name: string) => layer.params?.[name] ?? Number(settings?.find((s) => s.name === name)?.default ?? 0);
  const pct = (name: string) => get(name) / 100;
  const angle = (get("angle") * Math.PI) / 180;
  switch (layer.type) {
    case "zoom_in":
    case "zoom_out":
      return [pct("amount"), 0, 0, 0];
    case "exposure":
    case "flare":
    case "swirl":
    case "datamosh":
    case "morph":
    case "ripple":
    case "rotate_warp":
      return [pct("amount"), 0, 0, 0];
    case "horizontal_stretch":
    case "vertical_stretch":
      return [pct("amount"), layer.type === "vertical_stretch" ? 1 : 0, 0, 0];
    case "light_wipe":
    case "scanner_horizontal":
    case "scanner_vertical":
      return [angle, pct("glow"), 0, 0];
    case "flicker":
      return [Math.round(get("flashes")), 0, 0, 0];
    case "checkerboard":
      return [Math.round(get("tiles")), 0, 0, 0];
    case "pixel":
      return [pct("size"), 0, 0, 0];
    case "pan_around":
      return [pct("blur") * 0.3, 0, 0, 0];
    case "circle_in":
      return [pct("softness") / 2, 1, 1, 0];
    case "oval_in":
    case "oval_out":
      return [pct("softness") / 2, 1.7, layer.type === "oval_in" ? 1 : 0, 0];
    case "clock_wipe":
      return [pct("softness") / 2, 0, 0, 0];
    case "spin":
      return [get("turns"), pct("amount"), 0, 0];
    case "circle_reveal":
      return [pct("softness") / 2, 0, 0, 0];
    case "wipe_left":
    case "wipe_right":
    case "wipe_up":
    case "wipe_down":
    case "reveal":
      return [angle, pct("softness") / 2, 0, 0];
    case "whip_pan":
      // 50 is the blur it always had: an eighth of the move.
      return [angle, pct("blur") * 0.24, 0, 0];
    case "smooth_slide_up":
    case "smooth_slide_down":
    case "smooth_slide_left":
    case "smooth_slide_right":
    case "slide_bounce":
    case "pan_left":
    case "pan_right":
    case "pan_up":
    case "pan_down":
      return [angle, pct("blur") * 0.12, 0, 0];
    case "zoom_bounce":
    case "zoom_shake":
    case "zoom_ripple":
      // The next clip comes from a little further away, so the zoom keeps its direction.
      return [pct("amount"), pct("blur") * 0.5, 0.6, pct(layer.type === "zoom_shake" ? "shake" : "ripple") * 0.06];
    case "in_and_out":
      return [pct("amount"), pct("blur") * 0.5, 1 + pct("amount"), 0];
    default:
      return [angle, get("direction"), 0, 0];
  }
}

/**
 * WebGL2 compositor: draws a `Scene` (from @jamcut/core) into an offscreen accumulation buffer.
 * The same class renders previews, captured frames and exports.
 */
export class Compositor {
  readonly gl: WebGL2RenderingContext;
  width = 0;
  height = 0;
  private programs: Record<"copy" | "layer" | "pieces" | "color" | "blur" | "blend" | "subject", Program>;
  private hdrProgram: Program | null = null;
  /** 16-bit integer staging textures for HDR frames, by size. */
  private hdrStaging = new Map<string, WebGLTexture>();
  /** Framebuffers of textures that passes render into (HDR frames), so they can be reused and freed. */
  private ownedFbos = new WeakMap<WebGLTexture, WebGLFramebuffer>();
  private effectPrograms = new Map<number, Program>();
  private cutoutPrograms = new Map<number, Program>();
  private transitionPrograms = new Map<number, Program>();
  private vao: WebGLVertexArrayObject;
  private pool = new Map<string, Target[]>();
  private acc!: Target;
  private accAlt!: Target;
  private rasters = new Map<string, { info: TextureInfo; frame: number }>();
  private atlases = new Map<string, { cut: TextAtlas | null; info: TextureInfo | null; frame: number }>();
  private curves = new Map<string, WebGLTexture>();
  private identityLut: WebGLTexture;
  private frame = 0;
  private warnings = new Set<string>();

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.programs = {
      copy: new Program(gl, FULLSCREEN_VS, COPY_FS, "copy"),
      layer: new Program(gl, LAYER_VS, LAYER_FS, "layer"),
      pieces: new Program(gl, PIECES_VS, PIECES_FS, "text pieces"),
      color: new Program(gl, FULLSCREEN_VS, COLOR_FS, "color"),
      blur: new Program(gl, FULLSCREEN_VS, BLUR_FS, "blur"),
      blend: new Program(gl, FULLSCREEN_VS, BLEND_FS, "blend"),
      subject: new Program(gl, FULLSCREEN_VS, SUBJECT_FS, "subject"),
    };
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // 2x2x2 identity LUT so the sampler3D is always complete.
    this.identityLut = this.createLut(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1]), 2).tex;
  }

  setSize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    const canvas = this.gl.canvas as HTMLCanvasElement;
    canvas.width = width;
    canvas.height = height;
    if (this.acc) this.release(this.acc);
    if (this.accAlt) this.release(this.accAlt);
    this.acc = this.acquire(width, height);
    this.accAlt = this.acquire(width, height);
  }

  // ---------------------------------------------------------------- textures

  /** Texture unit used only for creating and uploading textures, so uploads never disturb the units a pass has bound. */
  private static readonly SCRATCH_UNIT = 15;

  private newTexture(): WebGLTexture {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + Compositor.SCRATCH_UNIT);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Upload opaque RGBA pixels (row 0 = top), reusing `existing` when the size matches. */
  uploadPixels(existing: TextureInfo | null, data: Uint8Array, width: number, height: number): TextureInfo {
    const gl = this.gl;
    const reuse = existing?.width === width && existing.height === height;
    const info = reuse ? existing : { tex: this.newTexture(), width, height };
    if (existing && info !== existing) gl.deleteTexture(existing.tex);
    gl.activeTexture(gl.TEXTURE0 + Compositor.SCRATCH_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, info.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (reuse) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return info;
  }

  /**
   * Upload a 16-bit HDR frame (ayuv64le: A, Y, Cb, Cr; row 0 = top; limited range BT.2020, PQ or HLG) and tone-map
   * it to SDR BT.709 on the GPU. The result is an ordinary 8-bit texture, reusing `existing`.
   */
  uploadHdr(existing: TextureInfo | null, data: Uint16Array, width: number, height: number, transfer: "pq" | "hlg", peakNits = 1000): TextureInfo {
    const gl = this.gl;
    const key = `${width}x${height}`;
    let staging = this.hdrStaging.get(key);
    gl.activeTexture(gl.TEXTURE0 + Compositor.SCRATCH_UNIT);
    if (!staging) {
      staging = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, staging);
      // Integer textures cannot be filtered; the pass reads texels 1:1.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16UI, width, height);
      this.hdrStaging.set(key, staging);
    } else gl.bindTexture(gl.TEXTURE_2D, staging);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, data);

    const reuse = existing?.width === width && existing.height === height && this.ownedFbos.has(existing.tex);
    if (existing && !reuse) this.deleteTexture(existing);
    let target: Target;
    if (reuse) target = { ...existing!, fbo: this.ownedFbos.get(existing!.tex)! };
    else {
      const tex = this.newTexture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      this.ownedFbos.set(tex, fbo);
      target = { tex, fbo, width, height };
    }
    this.hdrProgram ??= new Program(gl, FULLSCREEN_VS, HDR_FS, "hdr");
    this.pass(this.hdrProgram, target, (p) => {
      this.bind(0, staging);
      gl.uniform1i(p.loc("uTex"), 0);
      gl.uniform1i(p.loc("uTransfer"), transfer === "pq" ? 0 : 1);
      gl.uniform1f(p.loc("uPeak"), Math.max(400, peakNits));
    });
    if (this.hdrStaging.size > 4) {
      for (const [k, t] of this.hdrStaging) if (k !== key) gl.deleteTexture(t);
      this.hdrStaging = new Map([[key, staging]]);
    }
    return { tex: target.tex, width, height };
  }

  private uploadCanvas(r: Raster): TextureInfo {
    const gl = this.gl;
    const tex = this.newTexture();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return { tex, width: r.width, height: r.height };
  }

  /** Create a 3D LUT texture from `size^3` RGB triples (red varies fastest, as in .cube files). */
  createLut(data: Float32Array, size: number): LutTexture {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + Compositor.SCRATCH_UNIT);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, tex);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
    // RGBA16F with float input is filterable on every WebGL2 implementation (RGB16F is not reliable on ANGLE/Metal).
    const rgba = new Float32Array(size * size * size * 4);
    for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
      rgba[j] = data[i];
      rgba[j + 1] = data[i + 1];
      rgba[j + 2] = data[i + 2];
      rgba[j + 3] = 1;
    }
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, size, size, size, 0, gl.RGBA, gl.FLOAT, rgba);
    return { tex, size };
  }

  deleteTexture(info: TextureInfo | null | undefined) {
    if (!info) return;
    const fbo = this.ownedFbos.get(info.tex);
    if (fbo) {
      this.gl.deleteFramebuffer(fbo);
      this.ownedFbos.delete(info.tex);
    }
    this.gl.deleteTexture(info.tex);
  }

  private acquire(width: number, height: number): Target {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const free = this.pool.get(`${w}x${h}`);
    if (free?.length) return free.pop()!;
    const gl = this.gl;
    const tex = this.newTexture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, width: w, height: h };
  }

  private release(t: Target) {
    const key = `${t.width}x${t.height}`;
    const list = this.pool.get(key) ?? [];
    list.push(t);
    this.pool.set(key, list);
  }

  private trimPool() {
    let total = 0;
    for (const list of this.pool.values()) total += list.length;
    if (total <= 24) return;
    for (const [key, list] of this.pool) {
      if (key === `${this.width}x${this.height}`) continue;
      for (const t of list) {
        this.gl.deleteFramebuffer(t.fbo);
        this.gl.deleteTexture(t.tex);
      }
      this.pool.delete(key);
    }
  }

  // ---------------------------------------------------------------- passes

  private bind(unit: number, tex: WebGLTexture, target: number = this.gl.TEXTURE_2D) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(target, tex);
  }

  /** Full-screen pass into `target` (null = the canvas). */
  private pass(prog: Program, target: Target | null, setup: (p: Program) => void, opts: { blend?: boolean; flipY?: boolean } = {}) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.width : this.width, target ? target.height : this.height);
    gl.useProgram(prog.program);
    gl.uniform1f(prog.loc("uFlipY"), opts.flipY ? 1 : 0);
    if (opts.blend) gl.enable(gl.BLEND);
    else gl.disable(gl.BLEND);
    setup(prog);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private clear(target: Target, rgba: [number, number, number, number]) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** `first` holds a filter's curves: the person's own curves are applied to what comes out of them. */
  private curvesTexture(curves: ResolvedColor["curves"], first?: ResolvedColor["curves"]): WebGLTexture {
    const key = JSON.stringify([curves, first]);
    let tex = this.curves.get(key);
    if (tex) return tex;
    const [r, g, b, luma] = [sampleCurve(curves.red), sampleCurve(curves.green), sampleCurve(curves.blue), sampleCurve(curves.luma)];
    if (first) {
      // Both sets in one: the per-channel curves carry everything, and the shared one stays straight.
      const at = (table: Float32Array, v: number) => {
        const x = v * 255;
        const i = Math.min(254, Math.floor(x));
        return table[i] + (table[i + 1] - table[i]) * (x - i);
      };
      const shared = sampleCurve(first.luma);
      for (const [out, pts] of [[r, first.red], [g, first.green], [b, first.blue]] as const) {
        const own = out.slice();
        const channel = sampleCurve(pts);
        for (let i = 0; i < 256; i++) out[i] = at(own, at(luma, at(channel, shared[i])));
      }
      for (let i = 0; i < 256; i++) luma[i] = i / 255;
    }
    const data = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      data[i * 4] = Math.round(r[i] * 255);
      data[i * 4 + 1] = Math.round(g[i] * 255);
      data[i * 4 + 2] = Math.round(b[i] * 255);
      data[i * 4 + 3] = Math.round(luma[i] * 255);
    }
    tex = this.newTexture();
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, 256, 1, 0, this.gl.RGBA, this.gl.UNSIGNED_BYTE, data);
    if (this.curves.size > 32) {
      for (const t of this.curves.values()) this.gl.deleteTexture(t);
      this.curves.clear();
    }
    this.curves.set(key, tex);
    return tex;
  }

  private colorPass(src: TextureInfo, color: ResolvedColor, res: SceneResources): Target {
    const gl = this.gl;
    const out = this.acquire(src.width, src.height);
    let lut: LutTexture | null = null;
    if (color.lut && color.lut.intensity > 0) {
      lut = res.lut(color.lut);
      if (!lut) this.warnings.add(`LUT "${color.lut.id}" is not available; it was skipped`);
    }
    const curvesIdentity = Object.values(color.curves).every((pts) => pts.every((p) => Math.abs(p.x - p.y) < 1e-6));
    const curves = this.curvesTexture(color.curves, color.look?.curves);
    this.pass(this.programs.color, out, (p) => {
      this.bind(0, src.tex);
      gl.uniform1i(p.loc("uTex"), 0);
      this.bind(1, curves);
      gl.uniform1i(p.loc("uCurves"), 1);
      this.bind(2, lut?.tex ?? this.identityLut, gl.TEXTURE_3D);
      gl.uniform1i(p.loc("uLut"), 2);
      gl.uniform1fv(p.loc("uGrade"), GRADE_ORDER.map((k) => color.grade[k] / 100));
      const wheels = (["shadows", "midtones", "highlights", "global"] as const).flatMap((k) => {
        const added = color.look?.wheels[k];
        const look = added ? hueToRgb(added.hue).map((v) => v * (added.intensity / 100) * 0.3) : [0, 0, 0];
        return hueToRgb(color.wheels[k].hue).map((v, i) => v * (color.wheels[k].intensity / 100) * 0.3 + look[i]);
      });
      gl.uniform3fv(p.loc("uWheels"), wheels);
      const hsl = HSL_ORDER.flatMap((k) => [color.hsl[k].hue / 100, color.hsl[k].saturation / 100, color.hsl[k].luminance / 100]);
      gl.uniform3fv(p.loc("uHsl"), hsl);
      gl.uniform1f(p.loc("uHasHsl"), hsl.some((v) => v !== 0) ? 1 : 0);
      gl.uniform1f(p.loc("uHasCurves"), curvesIdentity && !color.look?.curves ? 0 : 1);
      gl.uniform1f(p.loc("uLutIntensity"), lut ? color.lut!.intensity / 100 : 0);
      gl.uniform1f(p.loc("uLutSize"), lut?.size ?? 2);
    });
    return out;
  }

  /** Gaussian blur with a radius of about `px` pixels (separable, repeated for large radii). */
  private blurTexture(src: TextureInfo, px: number): Target | null {
    const gl = this.gl;
    if (px < 0.5) return null;
    const iterations = Math.min(6, Math.max(1, Math.ceil(px / 12)));
    const r = px / Math.sqrt(iterations);
    let cur: TextureInfo = src;
    let last: Target | null = null;
    for (let i = 0; i < iterations * 2; i++) {
      const out = this.acquire(src.width, src.height);
      const horizontal = i % 2 === 0;
      const input = cur;
      this.pass(this.programs.blur, out, (p) => {
        this.bind(0, input.tex);
        gl.uniform1i(p.loc("uTex"), 0);
        gl.uniform2f(p.loc("uStep"), horizontal ? r / 8 / src.width : 0, horizontal ? 0 : r / 8 / src.height);
      });
      if (last) this.release(last);
      last = out;
      cur = out;
    }
    return last;
  }

  /** One subject effect: blur the background, or draw a glow/outline around the subject mask. */
  private subjectPass(src: TextureInfo, mask: TextureInfo, fx: ResolvedEffect, echo: (offset: number) => TextureInfo | null): Target | null {
    const gl = this.gl;
    const type = SUBJECT_TYPES[fx.effectId];
    if (type > 3) return this.cutoutPass(src, mask, fx, type, echo);
    if (!type) {
      this.warnings.add(`Subject effect "${fx.effectId}" is not rendered yet; it was skipped`);
      return null;
    }
    const num = (name: string, fallback: number) => (typeof fx.params[name] === "number" ? (fx.params[name] as number) : fallback);
    const short = Math.min(src.width, src.height);
    const blurred = type === 1 ? this.blurTexture(src, (num("radius", 40) / 100) * 0.06 * short) : null;
    const maskBlur = type !== 1 ? this.blurTexture(mask, ((type === 2 ? num("radius", 30) : num("width", 8)) / 100) * (type === 2 ? 0.12 : 0.25) * Math.min(mask.width, mask.height)) : null;
    const color = hexToRgba(typeof fx.params.color === "string" ? fx.params.color : "#FFFFFF");
    const out = this.acquire(src.width, src.height);
    this.pass(this.programs.subject, out, (p) => {
      this.bind(0, src.tex);
      gl.uniform1i(p.loc("uTex"), 0);
      this.bind(1, (blurred ?? src).tex);
      gl.uniform1i(p.loc("uBlurTex"), 1);
      this.bind(2, mask.tex);
      gl.uniform1i(p.loc("uMask"), 2);
      this.bind(3, (maskBlur ?? mask).tex);
      gl.uniform1i(p.loc("uMaskBlur"), 3);
      gl.uniform1i(p.loc("uType"), type);
      gl.uniform3f(p.loc("uColor"), color[0], color[1], color[2]);
      gl.uniform1f(p.loc("uAmount"), fx.intensity / 100);
    });
    if (blurred) this.release(blurred);
    if (maskBlur) this.release(maskBlur);
    return out;
  }

  /** A pass of a cutout recipe. */
  private cutoutPass(src: TextureInfo, mask: TextureInfo, fx: ResolvedEffect, type: number, echo: (offset: number) => TextureInfo | null): Target {
    const num = (name: string, fallback: number) => (typeof fx.params[name] === "number" ? (fx.params[name] as number) : fallback);
    const maskShort = Math.min(mask.width, mask.height);
    /** How far the mask is softened, in short sides of the picture. */
    const soft: Record<number, number> = { 4: 0.01 + num("radius", 40) * 0.0012, 6: 0.055, 7: 0.05, 8: 0.006 };
    const values: Record<number, number[]> = {
      5: [Math.min(0.95, num("length", 70) / 105), num("phase", 0)],
      6: [num("density", 16), num("size", 50) / 38, num("phase", 0)],
      7: [num("width", 30) * 0.00016, Math.floor(num("phase", 0) + 1e-6)],
      9: [num("progress", 0)],
      12: [num("strength", 100) / 100],
    };
    const maskBlur = soft[type] ? this.blurTexture(mask, soft[type] * maskShort) : null;
    const center = [5, 8, 10].includes(type) ? this.maskCenter(mask) : null;
    let hole: Target | null = null;
    let fill: Target | null = null;
    if (type === 8) {
      // Only a band beside the subject shows, so a small picture of the background is enough.
      hole = this.acquire(src.width / 4, src.height / 4);
      this.cutoutDraw(CUTOUT_HOLE, hole, { src, mask, maskBlur });
      fill = this.blurTexture(hole, 0.05 * Math.min(hole.width, hole.height));
    }
    const out = this.acquire(src.width, src.height);
    const echoes = type === 10 ? Array.from({ length: ECHOES }, (_, i) => (fx.frames?.[i] === undefined ? null : echo(fx.frames[i])) ?? mask) : [];
    this.cutoutDraw(type, out, { src, mask, maskBlur, center, fill: fill ?? hole, echoes, fx, params: type === 8 ? [num("scale", 1), num("x", 0), num("y", 0)] : values[type] });
    for (const t of [maskBlur, center, hole, fill]) if (t) this.release(t);
    return out;
  }

  /** The middle of a subject, as the one pixel of a picture. */
  private maskCenter(mask: TextureInfo): Target {
    const center = this.acquire(1, 1);
    this.cutoutDraw(CUTOUT_CENTER, center, { src: mask, mask });
    return center;
  }

  /** The mask of a subject after `subject.move`, for the effects drawn on top of it. */
  private movedMask(mask: TextureInfo, fx: ResolvedEffect): Target {
    const num = (name: string, fallback: number) => (typeof fx.params[name] === "number" ? (fx.params[name] as number) : fallback);
    const center = this.maskCenter(mask);
    const out = this.acquire(mask.width, mask.height);
    this.cutoutDraw(CUTOUT_MOVED_MASK, out, { src: mask, mask, center, fx, params: [num("scale", 1), num("x", 0), num("y", 0)] });
    this.release(center);
    return out;
  }

  private cutoutDraw(type: number, out: Target, a: { src: TextureInfo; mask: TextureInfo; maskBlur?: TextureInfo | null; center?: TextureInfo | null; fill?: TextureInfo | null; echoes?: TextureInfo[]; fx?: ResolvedEffect; params?: number[] }) {
    const gl = this.gl;
    this.pass(this.variantProgram(this.cutoutPrograms, cutoutShader, type, "cutout"), out, (p) => {
      const textures: [string, TextureInfo][] = [["uTex", a.src], ["uBlurTex", a.fill ?? a.src], ["uMask", a.mask], ["uMaskBlur", a.maskBlur ?? a.mask], ["uCenter", a.center ?? a.mask], ...(a.echoes ?? []).map((t, i): [string, TextureInfo] => [`uEcho${i}`, t])];
      textures.forEach(([name, t], unit) => {
        this.bind(unit, t.tex);
        gl.uniform1i(p.loc(name), unit);
      });
      const color = hexToRgba(typeof a.fx?.params.color === "string" ? a.fx.params.color : "#FFFFFF");
      const [x = 0, y = 0, z = 0, w = 0] = a.params ?? [];
      gl.uniform3f(p.loc("uColor"), color[0], color[1], color[2]);
      gl.uniform1f(p.loc("uAmount"), (a.fx?.intensity ?? 100) / 100);
      gl.uniform4f(p.loc("uParams"), x, y, z, w);
      gl.uniform1f(p.loc("uRotation"), ((typeof a.fx?.params.rotation === "number" ? a.fx.params.rotation : 0) * Math.PI) / 180);
      gl.uniform1f(p.loc("uAspect"), out.width > 1 ? a.src.width / a.src.height : 1);
    });
  }

  /** Compile just the selected variant and cache it for playback. */
  private variantProgram(cache: Map<number, Program>, source: (type: number) => string, type: number, name: string) {
    let program = cache.get(type);
    if (!program) {
      program = new Program(this.gl, FULLSCREEN_VS, source(type), `${name} ${type}`);
      cache.set(type, program);
    }
    return program;
  }

  /** One effect pass over `src`. */
  private runEffect(src: TextureInfo, type: number, params: [number, number, number, number], amount: number, time: number, aux?: TextureInfo, params2: [number, number, number, number] = [0, 0, 0, 0]): Target {
    const gl = this.gl;
    const program = this.variantProgram(this.effectPrograms, effectShader, type, "effect");
    const out = this.acquire(src.width, src.height);
    this.pass(program, out, (p) => {
      this.bind(0, src.tex);
      gl.uniform1i(p.loc("uTex"), 0);
      this.bind(1, (aux ?? src).tex);
      gl.uniform1i(p.loc("uAux"), 1);
      gl.uniform1f(p.loc("uAmount"), amount);
      gl.uniform4f(p.loc("uParams"), ...params);
      gl.uniform4f(p.loc("uParams2"), ...params2);
      gl.uniform2f(p.loc("uTexel"), 1 / src.width, 1 / src.height);
      gl.uniform1f(p.loc("uTime"), Math.floor(time * 30) % 997);
      gl.uniform1f(p.loc("uSeconds"), time);
    });
    return out;
  }

  private effectPass(src: TextureInfo, fx: ResolvedEffect, time: number): Target | null {
    const amount = fx.intensity / 100;
    const num = (name: string, fallback: number) => (typeof fx.params[name] === "number" ? (fx.params[name] as number) : fallback);
    if (amount <= 0) return null;
    const short = Math.min(src.width, src.height);
    if (fx.effectId === "blur") return this.blurTexture(src, amount * (num("radius", 50) / 50) * 0.04 * short);
    const type = EFFECT_TYPES[fx.effectId];
    if (!type) {
      this.warnings.add(`Effect "${fx.effectId}" is not rendered yet; it was skipped`);
      return null;
    }
    if (fx.effectId === "glow") {
      // Bright pass, blurred, added back over the layer.
      const bright = this.runEffect(src, type, [num("threshold", 70) / 100, 0, 0, 0], 1, time);
      const blurred = this.blurTexture(bright, Math.max(1, (num("radius", 30) / 100) * 0.08 * short));
      if (blurred) this.release(bright);
      const glow = blurred ?? bright;
      const out = this.runEffect(src, GLOW_ADD, [0, 0, 0, 0], amount, time, glow);
      this.release(glow);
      return out;
    }
    const scale = short / 1080;
    const pct = (name: string, fallback: number) => num(name, fallback) / 100;
    if (fx.effectId === "chroma_key") {
      const [r, g, b] = hexToRgba(typeof fx.params.keyColor === "string" ? fx.params.keyColor : "#00B140");
      return this.runEffect(src, type, [r, g, b, pct("similarity", 40)], amount, time, undefined, [pct("smoothness", 10), pct("spill", 50), 0, 0]);
    }
    if (fx.effectId.startsWith("pass.")) {
      const choice = (name: string, options: string[]) => Math.max(0, options.indexOf(String(fx.params[name])));
      const [r, g, b] = hexToRgba(typeof fx.params.color === "string" ? fx.params.color : "#FFFFFF");
      const angle = (name: string) => (num(name, 0) * Math.PI) / 180;
      const passes: Record<string, [[number, number, number, number], [number, number, number, number]?]> = {
        "pass.transform": [[num("x", 0), num("y", 0), num("scale", 1), angle("rotation")], [choice("edge", ["clamp", "repeat", "mirror", "transparent"]), 0, 0, 0]],
        "pass.reveal": [[num("progress", 1), choice("shape", ["line", "circle", "clock", "noise", "iris"]), angle("angle"), num("softness", 0.1)]],
        "pass.tile": [[num("columns", 2), num("rows", 2), num("gap", 0), num("mirror", 0)]],
        "pass.overlay": [[r, g, b, choice("blend", ["mix", "screen", "multiply", "add"])]],
        "pass.rays": [[num("x", 0.5), num("y", 0), num("count", 9), num("length", 0.8)], [r, g, b, num("phase", 0)]],
        "pass.particles": [[num("density", 12), num("size", 0.5), num("phase", 0), num("seed", 1)], [r, g, b, 0]],
        "pass.tone": [[num("exposure", 0), num("contrast", 0), num("saturation", 1), angle("hue")], [num("lift", 0), num("warmth", 0), 0, 0]],
        "pass.spin_blur": [[angle("angle"), 0, 0, 0]],
        "pass.scatter": [[num("progress", 0), num("size", 0.02), num("seed", 1), 0]],
        "pass.glitch": [[num("strength", 1), num("phase", 0), 0, 0]],
        "pass.glints": [[num("density", 10), num("size", 0.5), num("phase", 0), num("threshold", 0)], [r, g, b, num("seed", 1)]],
        "pass.flare": [[num("x", 0.3), num("y", 0.2), num("size", 1), 0], [r, g, b, 0]],
        "pass.dust": [[num("phase", 0), num("density", 5), 0, 0]],
        "pass.frame": [[choice("layout", ["border", "blur", "tall", "short"]), num("size", 0.9), num("radius", 0), 0], [r, g, b, 0]],
        "pass.film_gate": [[num("phase", 0), 0, 0, 0]],
        "pass.grid": [[num("columns", 3), num("rows", 3), num("gap", 0), num("mirror", 0)], [num("zoom", 1), 0, 0, 0]],
        "pass.strips": [[num("count", 3), num("gap", 0), 0, 0]],
        "pass.cards": [[choice("layout", ["stack", "popups", "clones"]), num("progress", 1), 0, 0], [r, g, b, 0]],
      };
      const [first, second] = passes[fx.effectId];
      if (fx.effectId === "pass.frame" && fx.params.layout === "blur") {
        // A wide blur of a small copy looks the same and costs a fraction.
        const small = this.acquire(Math.max(1, Math.round(src.width / 4)), Math.max(1, Math.round(src.height / 4)));
        this.pass(this.programs.copy, small, (p) => {
          this.bind(0, src.tex);
          this.gl.uniform1i(p.loc("uTex"), 0);
          this.gl.uniform1f(p.loc("uOpacity"), 1);
        });
        const blurred = this.blurTexture(small, 0.0175 * short);
        const out = this.runEffect(src, type, first, amount, time, blurred ?? small, second);
        if (blurred) this.release(blurred);
        this.release(small);
        return out;
      }
      return this.runEffect(src, type, first, amount, time, undefined, second);
    }
    const rad = (name: string, fallback: number) => (num(name, fallback) * Math.PI) / 180;
    const params: Record<string, [number, number, number, number]> = {
      vignette: [pct("softness", 60), 0, 0, 0],
      film_grain: [num("size", 1.5) * scale, 0, 0, 0],
      chromatic_aberration: [rad("angle", 0), 0, 0, 0],
      pixelate: [Math.max(1, num("size", 20) * scale), 0, 0, 0],
      posterize: [num("levels", 6), 0, 0, 0],
      mirror: [num("axis", 0), 0, 0, 0],
      motion_blur: [rad("angle", 0), pct("amount", 30), 0, 0],
      zoom_blur: [pct("amount", 30), 0, 0, 0],
      tilt_shift: [num("focus", 0.5), num("width", 0.3), 0, 0],
      light_leak: [num("hue", 30), num("speed", 1), 0, 0],
      vhs: [pct("tracking", 30), pct("noise", 20), 0, 0],
      glitch: [pct("amount", 40), num("speed", 3), 0, 0],
      halftone: [Math.max(2, num("dotSize", 8) * scale), 0, 0, 0],
      kaleidoscope: [num("segments", 6), 0, 0, 0],
      fisheye: [pct("amount", 40), 0, 0, 0],
      denoise: [pct("amount", 40), 0, 0, 0],
    };
    // Effects with an "amount" parameter scale their strength by it (the catalog default gives 1x).
    const AMOUNT_DEFAULTS: Record<string, number> = { film_grain: 25, sharpen: 40, chromatic_aberration: 20 };
    const strength =
      fx.effectId === "vignette" ? amount * (num("amount", 40) / 40) * 0.6
      : fx.effectId in AMOUNT_DEFAULTS ? amount * (num("amount", AMOUNT_DEFAULTS[fx.effectId]) / AMOUNT_DEFAULTS[fx.effectId])
      : amount;
    return this.runEffect(src, type, params[fx.effectId] ?? [0, 0, 0, 0], strength, time);
  }

  /** Runs color and effect passes over a source texture. Returns the result and the targets to release afterwards. */
  private process(src: TextureInfo, color: ResolvedColor | null, effects: ResolvedEffect[], res: SceneResources, time: number, layer?: MediaLayer): { tex: TextureInfo; owned: Target | null } {
    let cur: TextureInfo = src;
    let owned: Target | null = null;
    const advance = (next: Target | null) => {
      if (!next) return;
      if (owned) this.release(owned);
      owned = next;
      cur = next;
    };
    if (color) advance(this.colorPass(cur, color, res));
    effects.forEach((fx, i) => {
      if (fx.effectId === "pass.echo") advance(layer ? this.echoPass(cur, color, effects.slice(0, i), fx, res, time, layer) : null);
      else advance(this.effectPass(cur, fx, time));
    });
    return { tex: cur, owned };
  }

  /** Lays other moments of the clip over it, each with the color and effects the picture has so far. */
  private echoPass(src: TextureInfo, color: ResolvedColor | null, before: ResolvedEffect[], fx: ResolvedEffect, res: SceneResources, time: number, layer: MediaLayer): Target | null {
    const offsets = fx.frames ?? [];
    const furthest = Math.max(...offsets.map(Math.abs));
    const fade = typeof fx.params.fade === "number" ? fx.params.fade : 0.8;
    const lighten = fx.params.blend === "lighten";
    let out: Target | null = null;
    let total = 1;
    for (const offset of offsets) {
      const frame = res.frame?.(layer, offset);
      if (!frame) continue;
      const weight = (1 - fade * (Math.abs(offset) / furthest)) * (fx.intensity / 100);
      total += weight;
      const moment = this.process(frame, color, before, res, time, layer);
      // Mixing in one after the other like this ends in their weighted average.
      const next = this.runEffect(out ?? src, EFFECT_TYPES["pass.echo"], [lighten ? 1 : 0, 0, 0, 0], lighten ? weight : weight / total, time, moment.tex);
      if (moment.owned) this.release(moment.owned);
      if (out) this.release(out);
      out = next;
    }
    return out;
  }

  private drawQuad(target: Target, tex: TextureInfo, g: { cx: number; cy: number; width: number; height: number; rotationDegrees: number; opacity: number; mask: Mask; uv: [number, number, number, number] }) {
    const gl = this.gl;
    const p = this.programs.layer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(p.program);
    gl.enable(gl.BLEND);
    this.bind(0, tex.tex);
    gl.uniform1i(p.loc("uTex"), 0);
    gl.uniform2f(p.loc("uCanvas"), target.width, target.height);
    gl.uniform2f(p.loc("uCenter"), g.cx, g.cy);
    gl.uniform2f(p.loc("uSize"), g.width, g.height);
    gl.uniform1f(p.loc("uRotation"), (g.rotationDegrees * Math.PI) / 180);
    gl.uniform4f(p.loc("uUvRect"), ...g.uv);
    gl.uniform1f(p.loc("uOpacity"), g.opacity);
    const m = g.mask;
    const type = MASK_TYPES[m.type] ?? 0;
    gl.uniform1i(p.loc("uMaskType"), type);
    if (type) {
      const halfW = (m.sizeW * g.width) / 2;
      const halfH = (m.sizeH * g.height) / 2;
      gl.uniform2f(p.loc("uMaskCenter"), (m.centerX - 0.5) * g.width, (m.centerY - 0.5) * g.height);
      gl.uniform2f(p.loc("uMaskHalf"), halfW, halfH);
      gl.uniform1f(p.loc("uMaskRadius"), m.cornerRadius * Math.min(halfW, halfH));
      gl.uniform1f(p.loc("uMaskFeather"), (m.feather * Math.min(g.width, g.height)) / 2);
      gl.uniform1f(p.loc("uMaskRotation"), (m.rotation * Math.PI) / 180);
      gl.uniform1f(p.loc("uMaskInvert"), m.invert ? 1 : 0);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private raster(layer: Exclude<DrawLayer, MediaLayer | GroupLayer>): TextureInfo {
    const key = rasterKey(layer);
    const hit = this.rasters.get(key);
    if (hit) {
      hit.frame = this.frame;
      return hit.info;
    }
    const r = layer.kind === "text" ? rasterText(layer) : layer.kind === "caption" ? rasterCaption(layer) : layer.kind === "shape" ? rasterShape(layer) : rasterSticker(layer);
    const info = this.uploadCanvas(r);
    this.rasters.set(key, { info, frame: this.frame });
    if (this.rasters.size > 64) {
      for (const [k, v] of this.rasters) {
        if (this.frame - v.frame > 30) {
          this.gl.deleteTexture(v.info.tex);
          this.rasters.delete(k);
        }
      }
    }
    return info;
  }

  /** A text whose letters, words or lines are on the move. Null when it has to be drawn in one piece. */
  private renderPieces(layer: TextLayer | CaptionLayer): Target | null {
    const key = piecesKey(layer);
    let atlas = this.atlases.get(key);
    if (!atlas) {
      const cut = rasterPieces(layer);
      atlas = { cut, info: cut && this.uploadCanvas(cut), frame: this.frame };
      this.atlases.set(key, atlas);
      for (const [k, old] of this.atlases) {
        if (this.frame - old.frame <= 30 || this.atlases.size <= 8) continue;
        if (old.info) this.gl.deleteTexture(old.info.tex);
        this.atlases.delete(k);
      }
    }
    atlas.frame = this.frame;
    const { cut, info } = atlas;
    if (!cut || !info) return null;
    const pad = Math.min(Math.ceil(motionReach(layer.motions!) * layer.fontPx), Math.floor((4096 - Math.max(cut.textWidth, cut.textHeight)) / 2));
    if (pad < 0) return null;
    const shown = layer.kind === "text" ? shownCharacters(layer) : Infinity;
    const states = cut.pieces.map((piece, i) => {
      if (piece.start >= shown) return null;
      if (layer.kind === "text") return pieceState(layer.motions!, piece.place, cut.pieces.length);
      // Captions: every word starts when it is spoken, its letters one after the other.
      const first = cut.pieces.findIndex((p) => p.source === piece.source);
      const count = cut.pieces.filter((p) => p.source === piece.source).length;
      return pieceState(layer.motions!, i - first, count, layer.words[piece.source].startOffsetSeconds);
    });
    const at: number[] = [];
    const place: number[] = [];
    const turn: number[] = [];
    for (const c of cut.cells) {
      let s = c.piece === null ? null : states[c.piece];
      if (c.piece === null) {
        // A shared background stays where it is and is as visible as the clearest piece on it.
        const opacity = Math.max(...states.slice(c.from, c.to + 1).map((p) => p?.opacity ?? 0));
        s = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity, alt: 0 };
      }
      const opacity = (s?.opacity ?? 0) * (c.alt === "in" ? s!.alt : c.alt === "out" ? 1 - s!.alt : 1);
      if (!s || opacity <= 0) continue;
      at.push(c.u, c.v, c.width, c.height);
      place.push(c.pivotX + pad + s.x * layer.fontPx, c.pivotY + pad + s.y * layer.fontPx, c.x - c.pivotX, c.y - c.pivotY);
      turn.push(s.scaleX, s.scaleY, (s.rotation * Math.PI) / 180, opacity);
    }
    const out = this.acquire(cut.textWidth + pad * 2, cut.textHeight + pad * 2);
    this.clear(out, [0, 0, 0, 0]);
    const gl = this.gl;
    const p = this.programs.pieces;
    gl.viewport(0, 0, out.width, out.height);
    gl.useProgram(p.program);
    gl.enable(gl.BLEND);
    this.bind(0, info.tex);
    gl.uniform1i(p.loc("uTex"), 0);
    gl.uniform2f(p.loc("uCanvas"), out.width, out.height);
    gl.uniform2f(p.loc("uAtlas"), cut.width, cut.height);
    for (let i = 0; i < at.length; i += PIECES_PER_DRAW * 4) {
      const end = i + PIECES_PER_DRAW * 4;
      gl.uniform4fv(p.loc("uCell"), at.slice(i, end));
      gl.uniform4fv(p.loc("uPlace"), place.slice(i, end));
      gl.uniform4fv(p.loc("uTurn"), turn.slice(i, end));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(PIECES_PER_DRAW, (at.length - i) / 4));
    }
    return out;
  }

  /** A title with a color over its letters, or with its colors split and slices of it moved aside. */
  private renderOverlays(layer: TextLayer, src: TextureInfo): Target {
    const { glitch, tint } = layer;
    const pad = glitch ? Math.ceil(layer.fontPx * 0.5) : 0;
    const bare = (color: string) => {
      const { gradient, extraShadows, outerStroke, backgroundColor, shadowColor, strokeColor, rule, accents, ...style } = layer.style;
      void [gradient, extraShadows, outerStroke, backgroundColor, shadowColor, strokeColor, rule, accents];
      return this.raster({ ...layer, style: { ...style, color }, emphasis: layer.emphasis.map(({ color: own, backgroundColor: back, ...e }) => (void [own, back], e)) });
    };
    const out = this.acquire(src.width + pad * 2, src.height + pad * 2);
    this.clear(out, [0, 0, 0, 0]);
    const draw = (tex: TextureInfo, dx: number, opacity: number, from = 0, to = 1) =>
      this.drawQuad(out, tex, { cx: out.width / 2 + dx, cy: out.height / 2 + ((from + to) / 2 - 0.5) * tex.height, width: tex.width, height: tex.height * (to - from), rotationDegrees: 0, opacity, mask: defaultMask(), uv: [0, from, 1, to] });
    if (glitch) {
      const split = layer.fontPx * 0.07 * glitch.amount;
      const [red, cyan] = [bare("#FF1F4B"), bare("#19E3FF")];
      const slices = glitch.amount < 1 ? 1 : 7;
      for (let i = 0; i < slices; i++) {
        const moved = slices > 1 && steady(glitch.seed, i) > 0.55 ? (steady(glitch.seed, i + 50) - 0.5) * layer.fontPx * 0.5 : 0;
        for (const [tex, dx, opacity] of [[red, -split, 0.9], [cyan, split, 0.9], [src, 0, 1]] as const) {
          // Slices of the same height on canvases of different height.
          const edge = (n: number) => 0.5 + ((n / slices - 0.5) * src.height) / tex.height;
          const [from, to] = [Math.max(0, edge(i)), Math.min(1, edge(i + 1))];
          if (to > from) draw(tex, moved + dx, opacity, from, to);
        }
      }
    } else draw(src, 0, 1);
    if (tint) draw(bare(tint.color), 0, tint.amount);
    return out;
  }

  private drawLayer(target: Target, layer: DrawLayer, res: SceneResources, time: number) {
    if (layer.opacity <= 0) return;
    let src: TextureInfo | null;
    let width: number;
    let height: number;
    let uv: [number, number, number, number] = [0, 0, 1, 1];
    let group: Target | null = null;
    if (layer.kind === "group") {
      group = this.renderGroup(layer, res, time);
      src = group;
      width = layer.width;
      height = layer.height;
    } else if (layer.kind === "media") {
      src = res.media(layer);
      if (!src) {
        this.warnings.add(`No frame available for media ${layer.mediaId}`);
        return;
      }
      width = layer.width;
      height = layer.height;
      const c = layer.crop;
      uv = [c.left, c.top, 1 - c.right, 1 - c.bottom];
      if (layer.flip.horizontal) [uv[0], uv[2]] = [uv[2], uv[0]];
      if (layer.flip.vertical) [uv[1], uv[3]] = [uv[3], uv[1]];
    } else {
      if ((layer.kind === "text" || layer.kind === "caption") && layer.motions) group = this.renderPieces(layer);
      src = group ?? this.raster(layer);
      if (layer.kind === "text" && !group && (layer.glitch || layer.tint)) {
        group = this.renderOverlays(layer, src);
        src = group;
      }
      width = src.width;
      height = src.height;
    }
    let { tex, owned } = this.process(src, layer.color, layer.effects, res, time, layer.kind === "media" ? layer : undefined);
    if (layer.kind === "text" && layer.blurPx >= 0.5) {
      const blurred = this.blurTexture(tex, layer.blurPx);
      if (blurred) {
        if (owned) this.release(owned);
        owned = blurred;
        tex = blurred;
      }
    }
    if (layer.kind === "media" && layer.subjectEffects.length) {
      // The subject moves first: whatever surrounds it is then drawn around its new place.
      const isMove = (fx: ResolvedEffect) => fx.effectId === "subject.move";
      const moves = layer.subjectEffects.filter(isMove);
      for (const [i, fx] of [...moves, ...layer.subjectEffects.filter((fx) => !isMove(fx))].entries()) {
        const still = res.mask?.(layer, fx.instanceId) ?? null;
        const moved: Target[] = [];
        for (const m of moves.slice(0, i)) if (still) moved.push(this.movedMask(moved.at(-1) ?? still, m));
        const mask = moved.at(-1) ?? still;
        if (!mask) {
          this.warnings.add(`No subject mask frame for ${layer.elementId}; "${fx.effectId}" was skipped`);
          continue;
        }
        const next = this.subjectPass(tex, mask, fx, (offset) => res.mask?.(layer, fx.instanceId, offset) ?? null);
        for (const t of moved) this.release(t);
        if (!next) continue;
        if (owned) this.release(owned);
        owned = next;
        tex = next;
      }
    }
    let { cx, cy } = layer;
    if (layer.kind === "text") {
      width *= layer.stretch?.x ?? 1;
      height *= layer.stretch?.y ?? 1;
      if (width <= 0 || height <= 0 || layer.wipe === 0) width = height = 0;
      else if (layer.wipe !== undefined) {
        // Keep its left edge where it was.
        const back = (-(1 - layer.wipe) * width) / 2;
        const angle = (layer.rotationDegrees * Math.PI) / 180;
        cx += back * Math.cos(angle);
        cy += back * Math.sin(angle);
        uv = [0, 0, layer.wipe, 1];
        width *= layer.wipe;
      }
    }
    const geometry = { cx, cy, width, height, rotationDegrees: layer.rotationDegrees, opacity: width > 0 ? layer.opacity : 0, mask: layer.mask, uv };
    const mode = BLEND_MODES[layer.blendMode] ?? 0;
    if (mode === 0 || target !== this.acc) this.drawQuad(target, tex, geometry);
    else {
      const tmp = this.acquire(this.width, this.height);
      this.clear(tmp, [0, 0, 0, 0]);
      this.drawQuad(tmp, tex, geometry);
      const gl = this.gl;
      this.pass(this.programs.blend, this.accAlt, (p) => {
        this.bind(0, this.acc.tex);
        gl.uniform1i(p.loc("uBase"), 0);
        this.bind(1, tmp.tex);
        gl.uniform1i(p.loc("uLayer"), 1);
        gl.uniform1i(p.loc("uMode"), mode);
      });
      [this.acc, this.accAlt] = [this.accAlt, this.acc];
      this.release(tmp);
    }
    if (owned) this.release(owned);
    if (group) this.release(group);
  }

  /**
   * Draw a compound clip's layers into their own transparent canvas-sized target (the pipeline is
   * premultiplied, so it composites like any picture). Blend modes and adjustment layers inside
   * act on the group only.
   */
  private renderGroup(layer: GroupLayer, res: SceneResources, time: number): Target {
    const outer = [this.acc, this.accAlt] as const;
    this.acc = this.acquire(this.width, this.height);
    this.accAlt = this.acquire(this.width, this.height);
    this.clear(this.acc, [0, 0, 0, 0]);
    try {
      this.drawLayers(layer.layers, [0, 0, 0, 0], res, time);
      return this.acc;
    } finally {
      this.release(this.accAlt);
      [this.acc, this.accAlt] = outer;
    }
  }

  private drawLayers(layers: SceneLayer[], background: [number, number, number, number], res: SceneResources, time: number) {
    for (const layer of layers) {
      if (layer.kind === "adjustment") this.drawAdjustment(layer, res, time);
      else if (layer.kind === "transition") this.drawTransition(layer, background, res, time);
      else this.drawLayer(this.acc, layer, res, time);
    }
  }

  private drawAdjustment(layer: AdjustmentLayer, res: SceneResources, time: number) {
    if (layer.opacity <= 0 || (!layer.color && layer.effects.length === 0)) return;
    const { tex, owned } = this.process(this.acc, layer.color, layer.effects, res, time);
    if (!owned) return;
    const gl = this.gl;
    this.pass(this.programs.copy, this.acc, (p) => {
      this.bind(0, tex.tex);
      gl.uniform1i(p.loc("uTex"), 0);
      gl.uniform1f(p.loc("uOpacity"), layer.opacity);
    }, { blend: true });
    this.release(owned);
  }

  private drawTransition(layer: TransitionLayer, background: [number, number, number, number], res: SceneResources, time: number) {
    const gl = this.gl;
    const program = this.variantProgram(this.transitionPrograms, transitionShader, TRANSITION_TYPES[layer.type] ?? 0, "transition");
    const a = this.acquire(this.width, this.height);
    const b = this.acquire(this.width, this.height);
    this.clear(a, background);
    this.clear(b, background);
    if (layer.from) this.drawLayer(a, layer.from, res, time);
    if (layer.to) this.drawLayer(b, layer.to, res, time);
    this.pass(program, this.acc, (p) => {
      this.bind(0, a.tex);
      gl.uniform1i(p.loc("uFrom"), 0);
      this.bind(1, b.tex);
      gl.uniform1i(p.loc("uTo"), 1);
      gl.uniform1f(p.loc("uProgress"), layer.progress);
      const t = layer.progress;
      const easing = layer.easing ?? (findCatalogItem("transitions", layer.type)?.data as { easing?: EffectEasing } | undefined)?.easing;
      const ease = (x: number) => (easing ? effectEase(easing, x) : x * x * (3 - 2 * x));
      const [earlier, later] = [Math.max(0, t - 0.01), Math.min(1, t + 0.01)];
      gl.uniform1f(p.loc("uEased"), ease(t));
      // An easing that starts at full speed would blur the very first frame, so blur fades in and out at the ends.
      gl.uniform1f(p.loc("uSpeed"), ((ease(later) - ease(earlier)) / (later - earlier)) * Math.min(1, t * 10, (1 - t) * 10));
      gl.uniform1f(p.loc("uSettle"), t > 0.5 ? ease(t * 2 - 1) : 0);
      gl.uniform4f(p.loc("uParams"), ...transitionUniforms(layer));
      gl.uniform1f(p.loc("uAspect"), this.width / this.height);
    });
    this.release(a);
    this.release(b);
  }

  /** Draw a scene into the accumulation buffer. Returns warnings (skipped effects, missing frames). */
  render(scene: Scene, res: SceneResources): string[] {
    this.setSize(scene.width, scene.height);
    this.frame++;
    this.warnings.clear();
    const bg = hexToRgba(scene.backgroundColor);
    bg[3] = 1;
    this.clear(this.acc, bg);
    this.drawLayers(scene.layers, bg, res, scene.timeSeconds);
    this.trimPool();
    return [...this.warnings];
  }

  /** Read the rendered frame as RGBA bytes, top row first. `out` must hold width*height*4 bytes. */
  readPixels(out: Uint8Array) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.fbo);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  }

  /** Copy the rendered frame to the canvas (for toBlob / on-screen display). */
  present() {
    const gl = this.gl;
    this.pass(this.programs.copy, null, (p) => {
      this.bind(0, this.acc.tex);
      gl.uniform1i(p.loc("uTex"), 0);
      gl.uniform1f(p.loc("uOpacity"), 1);
    }, { flipY: true });
    gl.flush();
  }
}
