import { EFFECT_RECIPES } from "@jamcut/core";

/**
 * GLSL ES 3.00 sources. Convention: texture row 0 is the TOP of the image everywhere
 * (uploads, framebuffers and readPixels), so pixel y maps straight to clip y without flipping.
 * All layer textures are premultiplied alpha.
 */

export const FULLSCREEN_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform float uFlipY;
out vec2 vUv;
void main() {
  vUv = aPos;
  vec2 clip = aPos * 2.0 - 1.0;
  gl_Position = vec4(clip.x, mix(clip.y, -clip.y, uFlipY), 0.0, 1.0);
}`;

export const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uOpacity;
in vec2 vUv;
out vec4 outColor;
void main() { outColor = texture(uTex, vUv) * uOpacity; }`;

/** How many pieces of text one draw call moves: 4 of the 256 vectors every WebGL2 device has, each. */
export const PIECES_PER_DRAW = 48;

/** Pieces of text from an atlas, each with its own place, turn, size and opacity. */
export const PIECES_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform vec2 uCanvas;
uniform vec2 uAtlas;
uniform vec4 uCell[${PIECES_PER_DRAW}];   // place and size in the atlas
uniform vec4 uPlace[${PIECES_PER_DRAW}];  // point it turns around, and its top left corner from there
uniform vec4 uTurn[${PIECES_PER_DRAW}];   // scale x and y, radians, opacity
out vec2 vUv;
out float vOpacity;
void main() {
  vec4 cell = uCell[gl_InstanceID];
  vec4 place = uPlace[gl_InstanceID];
  vec4 turn = uTurn[gl_InstanceID];
  vec2 p = (place.zw + aPos * cell.zw) * turn.xy;
  float c = cos(turn.z);
  float s = sin(turn.z);
  p = place.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vUv = (cell.xy + aPos * cell.zw) / uAtlas;
  vOpacity = turn.w;
  gl_Position = vec4(p / uCanvas * 2.0 - 1.0, 0.0, 1.0);
}`;
export const PIECES_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
in float vOpacity;
out vec4 outColor;
void main() { outColor = texture(uTex, vUv) * vOpacity; }`;

/** Draws one layer quad with crop, flip, opacity, anti-aliased edges and a parametric mask. */
export const LAYER_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform vec2 uCanvas;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uRotation;
out vec2 vPx;
void main() {
  vec2 local = (aPos - 0.5) * (uSize + 2.0);
  vPx = local;
  float c = cos(uRotation);
  float s = sin(uRotation);
  vec2 p = uCenter + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  gl_Position = vec4(p / uCanvas * 2.0 - 1.0, 0.0, 1.0);
}`;

export const LAYER_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec4 uUvRect;      // u0, v0, u1, v1 (crop and flip already applied)
uniform float uOpacity;
uniform int uMaskType;     // 0 none, 1 rectangle, 2 ellipse, 3 line, 4 shutter
uniform vec2 uMaskCenter;  // px from the element center
uniform vec2 uMaskHalf;    // px
uniform float uMaskRadius; // px
uniform float uMaskFeather;// px
uniform float uMaskRotation;
uniform float uMaskInvert;
in vec2 vPx;
out vec4 outColor;

void main() {
  vec2 halfSize = uSize * 0.5;
  float edge = min(halfSize.x - abs(vPx.x), halfSize.y - abs(vPx.y));
  float alpha = clamp(edge + 0.5, 0.0, 1.0);
  vec2 local = clamp(vPx / uSize + 0.5, 0.0, 1.0);
  vec4 color = texture(uTex, mix(uUvRect.xy, uUvRect.zw, local));
  if (uMaskType != 0) {
    vec2 p = vPx - uMaskCenter;
    float c = cos(-uMaskRotation);
    float s = sin(-uMaskRotation);
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float sd;
    if (uMaskType == 1) {
      vec2 q = abs(p) - uMaskHalf + uMaskRadius;
      sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uMaskRadius;
    } else if (uMaskType == 2) {
      sd = (length(p / max(uMaskHalf, vec2(0.001))) - 1.0) * min(uMaskHalf.x, uMaskHalf.y);
    } else if (uMaskType == 3) {
      sd = p.y;
    } else {
      sd = abs(p.y) - uMaskHalf.y;
    }
    float f = max(uMaskFeather, 0.75);
    float m = smoothstep(f, -f, sd);
    alpha *= mix(m, 1.0 - m, uMaskInvert);
  }
  outColor = color * (alpha * uOpacity);
}`;

/** Color pipeline: 13-slider grade, 4 wheels, 8-band HSL, curves and a 3D LUT. */
export const COLOR_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uTex;
uniform sampler2D uCurves;   // 256x1: rgb = per-channel curves, a = master curve
uniform sampler3D uLut;
uniform float uGrade[13];    // normalized to -1..1 (fade 0..1)
uniform vec3 uWheels[4];     // rgb offsets: shadows, midtones, highlights, global
uniform vec3 uHsl[8];        // hue, saturation, luminance per band (-1..1)
uniform float uHasHsl;
uniform float uHasCurves;
uniform float uLutIntensity; // 0 disables
uniform float uLutSize;
in vec2 vUv;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  if (d < 1e-5) return vec3(0.0, 0.0, l);
  float s = d / (1.0 - abs(2.0 * l - 1.0) + 1e-5);
  float h;
  if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h * 60.0, clamp(s, 0.0, 1.0), l);
}

vec3 hsl2rgb(vec3 hsl) {
  float c = (1.0 - abs(2.0 * hsl.z - 1.0)) * hsl.y;
  float hp = mod(hsl.x, 360.0) / 60.0;
  float x = c * (1.0 - abs(mod(hp, 2.0) - 1.0));
  vec3 rgb;
  if (hp < 1.0) rgb = vec3(c, x, 0.0);
  else if (hp < 2.0) rgb = vec3(x, c, 0.0);
  else if (hp < 3.0) rgb = vec3(0.0, c, x);
  else if (hp < 4.0) rgb = vec3(0.0, x, c);
  else if (hp < 5.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return rgb + (hsl.z - c * 0.5);
}

void main() {
  vec4 src = texture(uTex, vUv);
  if (src.a < 1e-4) { outColor = vec4(0.0); return; }
  vec3 c = src.rgb / src.a;

  c *= exp2(uGrade[0] * 2.0);                       // exposure (+-2 stops)
  c += uGrade[1] * 0.25;                            // brightness
  c = (c - 0.5) * (1.0 + uGrade[2]) + 0.5;          // contrast
  float l = dot(c, LUMA);
  c += uGrade[3] * 0.35 * smoothstep(0.5, 1.0, l);  // highlights
  c += uGrade[4] * 0.35 * (1.0 - smoothstep(0.0, 0.5, l)); // shadows
  float wp = 1.0 - uGrade[5] * 0.25;                // whites
  float bp = -uGrade[6] * 0.25;                     // blacks
  c = (c - bp) / max(wp - bp, 0.05);
  c.r += uGrade[7] * 0.12;                          // temperature
  c.b -= uGrade[7] * 0.12;
  c.g -= uGrade[8] * 0.08;                          // tint (+ = magenta)
  c.rb += uGrade[8] * 0.04;
  l = dot(c, LUMA);
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + uGrade[9] * (1.0 - clamp(chroma, 0.0, 1.0))); // vibrance
  c = mix(vec3(l), c, 1.0 + uGrade[10]);            // saturation
  l = dot(c, LUMA);
  c += uGrade[11] * 0.3 * (1.0 - abs(2.0 * l - 1.0)) * (l - 0.5); // clarity (midtone contrast)
  c = mix(c, c * 0.8 + 0.12, uGrade[12]);           // fade

  l = clamp(dot(c, LUMA), 0.0, 1.0);
  float ws = (1.0 - l) * (1.0 - l);
  float wh = l * l;
  float wm = 1.0 - ws - wh;
  c += uWheels[0] * ws + uWheels[1] * wm + uWheels[2] * wh + uWheels[3];

  if (uHasHsl > 0.5) {
    vec3 hsl = rgb2hsl(clamp(c, 0.0, 1.0));
    float centers[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 280.0, 320.0);
    float widths[8] = float[8](30.0, 25.0, 30.0, 50.0, 45.0, 45.0, 35.0, 35.0);
    float dh = 0.0; float ds = 0.0; float dl = 0.0;
    for (int i = 0; i < 8; i++) {
      float d = abs(mod(hsl.x - centers[i] + 180.0, 360.0) - 180.0);
      float w = max(0.0, 1.0 - d / widths[i]) * smoothstep(0.02, 0.2, hsl.y);
      dh += uHsl[i].x * 30.0 * w;
      ds += uHsl[i].y * w;
      dl += uHsl[i].z * 0.25 * w;
    }
    hsl.x += dh;
    hsl.y = clamp(hsl.y * (1.0 + ds), 0.0, 1.0);
    hsl.z = clamp(hsl.z + dl, 0.0, 1.0);
    c = hsl2rgb(hsl);
  }

  c = clamp(c, 0.0, 1.0);
  if (uHasCurves > 0.5) {
    vec3 m = vec3(texture(uCurves, vec2(c.r * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).a,
                  texture(uCurves, vec2(c.g * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).a,
                  texture(uCurves, vec2(c.b * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).a);
    c = vec3(texture(uCurves, vec2(m.r * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).r,
             texture(uCurves, vec2(m.g * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).g,
             texture(uCurves, vec2(m.b * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).b);
  }
  if (uLutIntensity > 0.0) {
    vec3 graded = texture(uLut, c * ((uLutSize - 1.0) / uLutSize) + 0.5 / uLutSize).rgb;
    c = mix(c, graded, uLutIntensity);
  }
  outColor = vec4(clamp(c, 0.0, 1.0) * src.a, src.a);
}`;

/** Separable Gaussian blur; run once per axis. */
export const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uStep; // texel step * radius / 8
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) {
    float w = exp(-float(i * i) / 18.0);
    sum += texture(uTex, vUv + uStep * float(i)) * w;
    total += w;
  }
  outColor = sum / total;
}`;

/**
 * Layer effects (one pass each; blur and glow add separable blur passes in the compositor).
 * Texture row 0 is the top; colors are premultiplied. uParams carries each effect's parameters.
 */
export const effectShader = (type: number) => `#version 300 es
#define EFFECT_TYPE ${type}
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uAux;   // second input (glow: the blurred bright pass)
uniform float uAmount;    // effect intensity 0..1
uniform vec4 uParams;
uniform vec4 uParams2;    // more parameters for effects that need more than four
uniform vec2 uTexel;
uniform float uTime;      // frame counter (grain)
uniform float uSeconds;   // timeline seconds (animated effects)
in vec2 vUv;
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float TAU = 6.2831853;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash(vec2(i, 0.37)), hash(vec2(i + 1.0, 0.37)), f * f * (3.0 - 2.0 * f));
}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 hueColor(float deg) {
  vec3 k = mod(vec3(5.0, 3.0, 1.0) + deg / 60.0, 6.0);
  return 1.0 - clamp(min(k, 4.0 - k), 0.0, 1.0);
}
vec3 unpremul(vec4 c) { return c.a > 1e-4 ? c.rgb / c.a : vec3(0.0); }
// Width over height of the layer texture, and one "short side" in uv units on each axis.
float aspect() { return uTexel.y / uTexel.x; }
vec2 shortUv() { return uTexel / max(uTexel.x, uTexel.y); }
// BT.709 chroma (Cb, Cr) of a non-premultiplied color, and back.
vec2 toCbCr(vec3 p) { return vec2(dot(p, vec3(-0.1146, -0.3854, 0.5)), dot(p, vec3(0.5, -0.4542, -0.0458))); }
vec3 fromYCbCr(float y, vec2 cc) { return vec3(y + 1.5748 * cc.y, y - 0.1873 * cc.x - 0.4681 * cc.y, y + 1.8556 * cc.x); }
vec4 sampleOr(vec2 uv, vec4 outside) {
  return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? outside : texture(uTex, uv);
}

void main() {
  vec4 c = texture(uTex, vUv);
#if EFFECT_TYPE == 1 // vignette: amount (pre-scaled), softness
    float d = distance(vUv, vec2(0.5)) * 1.41421;
    float soft = mix(0.2, 0.9, uParams.x);
    c.rgb *= 1.0 - uAmount * smoothstep(1.0 - soft, 1.0, d);
#elif EFFECT_TYPE == 2 // sharpen
    vec4 blur = (texture(uTex, vUv + vec2(uTexel.x, 0.0)) + texture(uTex, vUv - vec2(uTexel.x, 0.0)) +
                 texture(uTex, vUv + vec2(0.0, uTexel.y)) + texture(uTex, vUv - vec2(0.0, uTexel.y))) * 0.25;
    c.rgb = clamp(c.rgb + (c.rgb - blur.rgb) * uAmount * 2.0, 0.0, c.a);
#elif EFFECT_TYPE == 3 // film grain: size px
    float n = hash(floor(vUv / (uTexel * max(uParams.x, 1.0))) + uTime) - 0.5;
    c.rgb = clamp(c.rgb + n * uAmount * 0.35 * c.a, 0.0, c.a);
#elif EFFECT_TYPE == 4 // chromatic aberration: angle rad
    vec2 dir = vec2(cos(uParams.x), sin(uParams.x)) * uAmount * 0.02;
    c.r = texture(uTex, vUv + dir).r;
    c.b = texture(uTex, vUv - dir).b;
#elif EFFECT_TYPE == 5 // pixelate: cell px
    vec2 cell = uTexel * max(uParams.x, 1.0);
    c = texture(uTex, (floor(vUv / cell) + 0.5) * cell);
#elif EFFECT_TYPE == 6 // posterize: levels
    float levels = max(uParams.x, 2.0);
    if (c.a > 1e-4) c.rgb = floor(c.rgb / c.a * levels + 0.5) / levels * c.a;
#elif EFFECT_TYPE == 7 // mirror: axis (0 vertical seam, 1 horizontal)
    vec2 uv = uParams.x < 0.5 ? vec2(vUv.x > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y) : vec2(vUv.x, vUv.y > 0.5 ? 1.0 - vUv.y : vUv.y);
    c = texture(uTex, uv);
#elif EFFECT_TYPE == 8 // motion blur: angle rad, length 0..1
    vec2 d = vec2(cos(uParams.x), sin(uParams.x)) * uParams.y * 0.06 * shortUv();
    vec4 s = vec4(0.0);
    for (int i = -8; i <= 8; i++) s += texture(uTex, vUv + d * float(i) / 8.0);
    c = mix(c, s / 17.0, uAmount);
#elif EFFECT_TYPE == 9 // zoom blur: strength 0..1
    vec2 d = (vUv - 0.5) * uParams.x * 0.3;
    vec4 s = vec4(0.0);
    for (int i = 0; i < 16; i++) s += texture(uTex, vUv - d * float(i) / 15.0);
    c = mix(c, s / 16.0, uAmount);
#elif EFFECT_TYPE == 10 // tilt shift: focus line y, sharp band width
    float f = smoothstep(uParams.y * 0.5, uParams.y * 0.5 + 0.25, abs(vUv.y - uParams.x));
    vec2 r = f * 0.025 * shortUv();
    vec4 s = c;
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.39996;
      float rr = sqrt((float(i) + 0.5) / 24.0);
      s += texture(uTex, vUv + vec2(cos(a), sin(a)) * rr * r);
    }
    c = mix(c, s / 25.0, uAmount);
#elif EFFECT_TYPE == 11 // glow, step 1: keep what is brighter than the threshold
    float l = dot(unpremul(c), LUMA);
    c *= smoothstep(uParams.x, min(1.0, uParams.x + 0.25), l);
#elif EFFECT_TYPE == 12 // glow, step 2: add the blurred highlights
    vec4 g = texture(uAux, vUv) * uAmount * 1.6;
    float a = max(c.a, min(1.0, g.a));
    c = vec4(min(c.rgb + g.rgb, vec3(a)), a);
#elif EFFECT_TYPE == 13 // light leak: hue deg, speed
    float t = uSeconds * max(uParams.y, 0.05) * 0.35;
    vec2 center = vec2(0.1 + 0.8 * noise1(t), 0.05 + 0.35 * noise1(t + 17.0));
    float d = distance(vUv * vec2(aspect(), 1.0), center * vec2(aspect(), 1.0));
    float leak = smoothstep(0.95, 0.0, d) * (0.55 + 0.45 * noise1(t * 1.7 + 5.0)) * uAmount;
    vec3 tint = mix(hueColor(uParams.x), vec3(1.0, 0.9, 0.7), 0.25) * leak * c.a;
    c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - tint);       // screen
    c.rgb = min(c.rgb, vec3(c.a));
#elif EFFECT_TYPE == 15 // VHS: tracking 0..1, noise 0..1
    float frame = floor(uSeconds * 30.0);
    float line = floor(vUv.y / uTexel.y);
    float band = exp(-pow((fract(vUv.y + uSeconds * 0.18) - 0.5) * 18.0, 2.0));
    float jitter = (hash(vec2(line * 0.013, frame)) - 0.5) * uParams.x * 0.006 + band * uParams.x * 0.03;
    vec2 uv = vUv + vec2(jitter, 0.0);
    vec4 base = texture(uTex, uv);
    float ca = 0.003 + 0.004 * uParams.x;
    vec3 col = vec3(texture(uTex, uv + vec2(ca, 0.0)).r, base.g, texture(uTex, uv - vec2(ca, 0.0)).b);
    col *= 0.88 + 0.12 * sin(line * 3.14159 * 0.5);
    col = mix(col, vec3(dot(col, LUMA)), 0.25);
    col += (hash(vUv * 731.0 + frame) - 0.5) * uParams.y * 0.35 * base.a;
    c = mix(c, vec4(clamp(col, 0.0, base.a), base.a), uAmount);
#elif EFFECT_TYPE == 16 // glitch: strength 0..1, speed
    float t = floor(uSeconds * max(uParams.y, 0.1) * 4.0);
    float burst = step(0.5, hash(vec2(t, 3.1)));
    float rows = floor(vUv.y * (6.0 + 26.0 * hash(vec2(t, 7.0))));
    float shift = (hash(vec2(rows, t)) - 0.5) * 0.25 * uParams.x * burst * step(0.55, hash(vec2(rows * 1.7, t + 1.0)));
    vec2 uv = vec2(vUv.x + shift, vUv.y);
    float ca = 0.02 * uParams.x * burst;
    vec4 g = texture(uTex, uv);
    g.r = texture(uTex, uv + vec2(ca, 0.0)).r;
    g.b = texture(uTex, uv - vec2(ca, 0.0)).b;
    c = mix(c, g, uAmount);
#elif EFFECT_TYPE == 17 // halftone: dot pitch px
    float cell = max(uParams.x, 2.0);
    mat2 rot = mat2(0.70711, 0.70711, -0.70711, 0.70711);
    vec2 px = rot * (vUv / uTexel);
    vec2 centerPx = (floor(px / cell) + 0.5) * cell;
    vec4 s = texture(uTex, (transpose(rot) * centerPx) * uTexel);
    float r = sqrt(clamp(1.0 - dot(unpremul(s), LUMA), 0.0, 1.0)) * cell * 0.7071;
    float ink = 1.0 - smoothstep(r - 0.75, r + 0.75, distance(px, centerPx));
    vec3 paper = vec3(0.97, 0.96, 0.93);
    c = mix(c, vec4(mix(paper, vec3(0.05), ink) * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 18 // kaleidoscope: segments
    vec2 p = (vUv - 0.5) * vec2(aspect(), 1.0);
    float seg = TAU / max(uParams.x, 2.0);
    float a = mod(atan(p.y, p.x), seg);
    a = abs(a - seg * 0.5);
    vec2 q = vec2(cos(a), sin(a)) * length(p) / vec2(aspect(), 1.0);
    c = mix(c, texture(uTex, q + 0.5), uAmount);
#elif EFFECT_TYPE == 19 // fisheye: strength 0..1 (edges stay put, the middle bulges)
    vec2 p = (vUv * 2.0 - 1.0) * vec2(aspect(), 1.0) / max(aspect(), 1.0);
    float r2 = dot(p, p);
    float k = uParams.x * 0.65;
    vec2 q = p * (1.0 - k + k * r2) * max(aspect(), 1.0) / vec2(aspect(), 1.0);
    c = mix(c, sampleOr(q * 0.5 + 0.5, vec4(0.0)), uAmount);
#elif EFFECT_TYPE == 22 // denoise: strength 0..1 (edge-preserving)
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    float range = 0.01 + 0.09 * uParams.x;
    for (int y = -2; y <= 2; y++) {
      for (int x = -2; x <= 2; x++) {
        vec4 s = texture(uTex, vUv + vec2(float(x), float(y)) * uTexel * 1.5);
        vec3 d = s.rgb - c.rgb;
        float w = exp(-float(x * x + y * y) / 4.5) * exp(-dot(d, d) / range);
        sum += s * w;
        wsum += w;
      }
    }
    c = mix(c, sum / wsum, uAmount);
#elif EFFECT_TYPE == 23 // chroma key: uParams = key rgb, similarity 0..1; uParams2 = smoothness 0..1, spill 0..1
    // Keyed on chroma distance only, so shadows on the screen key like the lit parts.
    vec3 rgb = unpremul(c);
    vec2 key = toCbCr(uParams.rgb);
    vec2 cc = toCbCr(rgb);
    float edge0 = uParams.w * 0.4;
    float keep = smoothstep(edge0, edge0 + max(uParams2.x * 0.3, 0.002), distance(cc, key));
    // Spill: take out the part of the remaining chroma that points toward the key color.
    vec2 dir = length(key) > 1e-4 ? normalize(key) : vec2(0.0);
    float toward = max(0.0, dot(cc, dir));
    vec3 despilled = clamp(fromYCbCr(dot(rgb, LUMA), cc - dir * toward * uParams2.y), 0.0, 1.0);
    float alpha = mix(1.0, keep, uAmount);
    c = vec4(mix(rgb, despilled, uAmount) * c.a * alpha, c.a * alpha);
#elif EFFECT_TYPE == 30 // transform: x, y, scale, radians; params2 = edge 0 clamp, 1 repeat, 2 mirror, 3 transparent
    vec2 p = (vUv - 0.5 - uParams.xy) * vec2(aspect(), 1.0);
    float cs = cos(uParams.w);
    float sn = sin(uParams.w);
    p = vec2(p.x * cs + p.y * sn, p.y * cs - p.x * sn) / max(uParams.z, 1e-4);
    vec2 q = p / vec2(aspect(), 1.0) + 0.5;
    if (uParams2.x > 2.5) {
      // Distance to the nearest edge in output pixels, for a smooth border.
      vec2 inside = min(q, 1.0 - q) * uParams.z / uTexel;
      c = texture(uTex, q) * clamp(min(inside.x, inside.y) + 0.5, 0.0, 1.0);
    } else {
      if (uParams2.x > 1.5) q = 1.0 - abs(1.0 - mod(q, 2.0));
      else if (uParams2.x > 0.5) q = fract(q);
      c = texture(uTex, q);
    }
#elif EFFECT_TYPE == 31 // reveal: progress, shape 0 line, 1 circle, 2 clock, 3 noise; radians, softness
    vec2 p = (vUv - 0.5) * vec2(aspect(), 1.0);
    float d; // 0 where the reveal starts .. 1 where it ends
    if (uParams.y < 0.5) {
      vec2 dir = vec2(cos(uParams.z), sin(uParams.z));
      float reach = 0.5 * (abs(dir.x) * aspect() + abs(dir.y));
      d = dot(p, dir) / reach * 0.5 + 0.5;
    } else if (uParams.y < 1.5) d = length(p) / (0.5 * length(vec2(aspect(), 1.0)));
    else if (uParams.y < 2.5) d = fract((atan(p.x, -p.y) - uParams.z) / TAU + 1.0);
    else d = valueNoise(vUv * vec2(aspect(), 1.0) * 9.0);
    float soft = max(uParams.w, 0.002);
    float shown = 1.0 - smoothstep(0.0, soft, d - uParams.x * (1.0 + soft) + soft);
    c *= mix(1.0, shown, uAmount);
#elif EFFECT_TYPE == 32 // tile: columns, rows, gap, mirror
    vec2 g = vUv * max(uParams.xy, 1.0);
    vec2 cell = floor(g);
    vec2 f = fract(g);
    if (uParams.w > 0.5) f = mix(f, 1.0 - f, mod(cell, 2.0));
    vec2 q = (f - 0.5) / max(1.0 - uParams.z, 0.01) + 0.5;
    c = mix(c, sampleOr(q, vec4(0.0)), uAmount);
#elif EFFECT_TYPE == 33 // overlay: rgb, blend 0 mix, 1 screen, 2 multiply, 3 add
    vec3 tint = uParams.rgb * c.a;
    vec3 over = uParams.w < 0.5 ? tint : uParams.w < 1.5 ? c.rgb + tint - c.rgb * uParams.rgb : uParams.w < 2.5 ? c.rgb * uParams.rgb : min(c.rgb + tint, vec3(c.a));
    c.rgb = mix(c.rgb, over, uAmount);
#elif EFFECT_TYPE == 34 // rays: x, y, count, length; params2 = rgb, phase
    vec2 p = (vUv - uParams.xy) * vec2(aspect(), 1.0);
    float a = atan(p.y, p.x) / TAU;
    // Two rings of beams turning against each other, whole numbers so they close.
    float n = max(floor(uParams.z), 1.0);
    float beams = pow(0.5 + 0.5 * cos(TAU * (a * n + uParams2.w)), 6.0) * 0.6 + pow(0.5 + 0.5 * cos(TAU * (a * (n + 3.0) - uParams2.w * 0.7)), 10.0) * 0.5;
    float fall = 1.0 - smoothstep(0.0, max(uParams.w, 0.01) * length(vec2(aspect(), 1.0)), length(p));
    vec3 light = uParams2.rgb * (beams * fall + fall * fall * 0.35) * uAmount * c.a;
    c.rgb = c.rgb + light - c.rgb * min(light, vec3(1.0));
    c.rgb = min(c.rgb, vec3(c.a));
#elif EFFECT_TYPE == 36 // echo: uAux is another moment of the clip; blend 0 mix, 1 lighten
    vec4 other = texture(uAux, vUv);
    c = uParams.x < 0.5 ? mix(c, other, uAmount) : max(c, other * uAmount);
#elif EFFECT_TYPE == 35 // particles: density, size, phase, seed; params2 = rgb
    vec2 g = vUv * vec2(aspect(), 1.0) * max(uParams.x, 1.0) + vec2(0.0, uParams.z);
    float glow = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 cell = floor(g) + vec2(float(x), float(y));
        vec2 at = cell + vec2(hash(cell + uParams.w), hash(cell.yx + uParams.w + 5.3));
        float big = hash(cell + uParams.w + 11.9);
        float twinkle = 0.6 + 0.4 * sin(TAU * (uParams.z * 0.5 + hash(cell + uParams.w + 23.1)));
        float r = uParams.y * (0.25 + 0.75 * big) * 0.5;
        glow += step(0.35, big) * twinkle * (1.0 - smoothstep(r * 0.2, max(r, 1e-3), distance(g, at)));
      }
    }
    vec3 light = uParams2.rgb * min(glow, 1.0) * uAmount * c.a;
    c.rgb = min(c.rgb + light - c.rgb * light / max(c.a, 1e-4), vec3(c.a));
#endif
  outColor = c;
}`;

/** Effects limited to a subject mask: 1 background_blur, 2 subject_glow, 3 outline. */
export const SUBJECT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uBlurTex;
uniform sampler2D uMask;
uniform sampler2D uMaskBlur;
uniform int uType;
uniform vec3 uColor;
uniform float uAmount;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 c = texture(uTex, vUv);
  float m = clamp(texture(uMask, vUv).r, 0.0, 1.0);
  if (uType == 1) {
    vec4 b = texture(uBlurTex, vUv);
    outColor = mix(c, mix(b, c, m), uAmount);
  } else if (uType == 2) {
    float g = texture(uMaskBlur, vUv).r;
    float halo = clamp(g * 1.8, 0.0, 1.0) * (1.0 - m) * uAmount;
    outColor = vec4(min(c.rgb + uColor * halo, vec3(1.0)), max(c.a, halo));
  } else {
    float g = texture(uMaskBlur, vUv).r;
    float ring = smoothstep(0.02, 0.12, g) * (1.0 - smoothstep(0.35, 0.6, m)) * uAmount;
    outColor = mix(c, vec4(uColor, 1.0), ring);
  }
}`;

export const SUBJECT_TYPES: Record<string, number> = { background_blur: 1, subject_glow: 2, outline: 3 };

/** Composites a premultiplied layer over the opaque backdrop with a blend mode. */
export const BLEND_FS = `#version 300 es
precision highp float;
uniform sampler2D uBase;
uniform sampler2D uLayer;
uniform int uMode;
in vec2 vUv;
out vec4 outColor;

float softLight(float b, float s) {
  return s < 0.5 ? b - (1.0 - 2.0 * s) * b * (1.0 - b) : b + (2.0 * s - 1.0) * ((b < 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b)) - b);
}

void main() {
  vec3 b = texture(uBase, vUv).rgb;
  vec4 layer = texture(uLayer, vUv);
  if (layer.a < 1e-4) { outColor = vec4(b, 1.0); return; }
  vec3 s = layer.rgb / layer.a;
  vec3 r;
  if (uMode == 1) r = b * s;                                   // multiply
  else if (uMode == 2) r = 1.0 - (1.0 - b) * (1.0 - s);        // screen
  else if (uMode == 3) r = mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b)); // overlay
  else if (uMode == 4) r = min(b, s);                          // darken
  else if (uMode == 5) r = max(b, s);                          // lighten
  else if (uMode == 6) r = min(vec3(1.0), b / max(1.0 - s, vec3(1e-4))); // colorDodge
  else if (uMode == 7) r = 1.0 - min(vec3(1.0), (1.0 - b) / max(s, vec3(1e-4))); // colorBurn
  else if (uMode == 8) r = vec3(softLight(b.r, s.r), softLight(b.g, s.g), softLight(b.b, s.b));
  else if (uMode == 9) r = mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s)); // hardLight
  else if (uMode == 10) r = abs(b - s);                        // difference
  else if (uMode == 11) r = min(vec3(1.0), b + s);             // add
  else r = s;
  outColor = vec4(mix(b, r, layer.a), 1.0);
}`;

export const transitionShader = (type: number) => `#version 300 es
#define TRANSITION_TYPE ${type}
precision highp float;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uProgress;
uniform float uAspect;
uniform float uEased;    // progress with the easing applied; spring and overshoot pass 1
uniform vec4 uParams;    // the transition's settings
uniform float uSpeed;    // how fast uEased changes, per transition length: what motion blur follows
uniform float uSettle;   // the easing over the second half only, 0 before the cut
in vec2 vUv;
out vec4 outColor;

bool inFrame(vec2 q) { return q.x >= 0.0 && q.y >= 0.0 && q.x <= 1.0 && q.y <= 1.0; }
vec2 mirrored(vec2 q) { return 1.0 - abs(1.0 - mod(q, 2.0)); }
// Direction of an angle (radians, 0 right, a quarter turn down), exact for the four straight ones.
vec2 direction(float a) { vec2 d = vec2(cos(a), sin(a)); return mix(d, vec2(0.0), lessThan(abs(d), vec2(1e-5))); }
// Fixed per pixel, 0..1: shifts blur samples between pixels so a wide blur shows no stripes.
float dither() { return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); }
// How far a picture moves, in uv, to leave the frame in a direction.
vec2 travel(float a) {
  vec2 d = direction(a);
  float far = min(abs(d.x) > 0.0 ? uAspect / abs(d.x) : 1e6, abs(d.y) > 0.0 ? 1.0 / abs(d.y) : 1e6);
  return d * far / vec2(uAspect, 1.0);
}
// 0 at the edge a direction points away from, 1 at the edge it points to.
float along(vec2 uv, float a) {
  vec2 d = direction(a);
  return dot((uv - 0.5) * vec2(uAspect, 1.0), d) / (abs(d.x) * uAspect + abs(d.y)) + 0.5;
}
// A flat picture turned around the vertical axis (radians) and seen from the front. xy = uv in it, z = how far back, w = 1 if hit.
// It sits 'depth' in front of the axis, so four of them a quarter turn apart make a cube.
vec4 turned(vec2 uv, float turn, float depth, float back) {
  const float eye = 2.2;
  vec3 ray = vec3((uv - 0.5) * 2.0, eye);
  vec3 origin = vec3(0.0, 0.0, -eye - depth - back);
  vec3 normal = vec3(sin(turn), 0.0, -cos(turn));
  float facing = dot(ray, normal);
  if (facing > -1e-4) return vec4(0.0);
  float t = (depth - dot(origin, normal)) / facing;
  vec3 hit = origin + ray * t;
  vec2 q = vec2(dot(hit, vec3(cos(turn), 0.0, sin(turn))), hit.y) * 0.5 + 0.5;
  return vec4(q, t, inFrame(q) ? 1.0 : 0.0);
}

void main() {
  float p = uProgress;
  float e = uEased;
  vec2 uv = vUv;
  vec4 a = texture(uFrom, uv);
  vec4 b = texture(uTo, uv);
  vec4 c;
#if TRANSITION_TYPE == 1
  c = p < 0.5 ? mix(a, vec4(0.0, 0.0, 0.0, 1.0), p * 2.0) : mix(vec4(0.0, 0.0, 0.0, 1.0), b, p * 2.0 - 1.0);
#elif TRANSITION_TYPE == 2
  c = p < 0.5 ? mix(a, vec4(1.0), p * 2.0) : mix(vec4(1.0), b, p * 2.0 - 1.0);
#elif TRANSITION_TYPE == 3 // slide: the next clip moves in over this one
  vec2 v = travel(uParams.x);
  vec2 q = uv + v * (1.0 - e);
  c = inFrame(q) ? texture(uTo, q) : e > 1.0 ? texture(uTo, mirrored(q)) : a;
#elif TRANSITION_TYPE == 7 // push: the next clip pushes this one out
  vec2 v = travel(uParams.x);
  vec2 q = uv + v * (1.0 - e);
  vec2 r = uv - v * e;
  c = inFrame(q) ? texture(uTo, q) : inFrame(r) ? texture(uFrom, r) : e > 1.0 ? texture(uTo, mirrored(q)) : texture(uFrom, mirrored(r));
#elif TRANSITION_TYPE == 4 // smooth push: both clips are one strip that moves, blurred by its own speed
  vec2 v = travel(uParams.x);
  vec4 s = vec4(0.0);
  float shift = dither();
  for (int i = 0; i < 20; i++) {
    float at = e + ((float(i) + shift) / 20.0 - 0.5) * uSpeed * uParams.y;
    vec2 q = uv + v * (1.0 - at);
    vec2 r = uv - v * at;
    s += inFrame(q) ? texture(uTo, q) : inFrame(r) ? texture(uFrom, r) : at > 1.0 ? texture(uTo, mirrored(q)) : texture(uFrom, mirrored(r));
  }
  c = s / 20.0;
#elif TRANSITION_TYPE == 5 || TRANSITION_TYPE == 6 || TRANSITION_TYPE == 8 // zoom through the cut; 6 adds shake, 8 a ripple
  // This clip speeds up into the cut and the next one settles out of it.
  float before = min(p * 2.0, 1.0);
  float rush = before * before * before;
  float peak = 1.0 - abs(2.0 * p - 1.0);
  vec2 square = vec2(uAspect, 1.0);
  vec2 m = (uv - 0.5) * square;
#if TRANSITION_TYPE == 6
  m += vec2(sin(p * 43.0) + 0.5 * sin(p * 71.0 + 1.0), cos(p * 37.0) + 0.5 * sin(p * 83.0)) * uParams.w * peak;
#elif TRANSITION_TYPE == 8
  float d = length(m);
  m += m / max(d, 1e-4) * sin(d * 38.0 - p * 22.0) * uParams.w * peak * smoothstep(0.0, 0.1, d);
#endif
  float fromScale = 1.0 + uParams.x * rush;
  float toScale = max(mix(uParams.z, 1.0, uSettle), 0.05);
  float blur = uParams.y * peak * peak;
  float mixed = smoothstep(0.42, 0.58, p);
  float shift = dither();
  vec4 sa = vec4(0.0);
  vec4 sb = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    vec2 w = m * (1.0 - blur * (float(i) + shift) / 16.0) / square;
    if (mixed < 1.0) sa += texture(uFrom, mirrored(w / fromScale + 0.5));
    if (mixed > 0.0) sb += texture(uTo, mirrored(w / toScale + 0.5));
  }
  c = mix(sa, sb, mixed) / 16.0;
#elif TRANSITION_TYPE == 9
  c = mix(texture(uFrom, (uv - 0.5) / max(1.0 + e * uParams.x, 0.01) + 0.5), b, smoothstep(0.2, 0.8, p));             // zoom_in
#elif TRANSITION_TYPE == 10
  c = mix(a, texture(uTo, (uv - 0.5) / max(1.0 + (1.0 - e) * uParams.x, 0.01) + 0.5), smoothstep(0.2, 0.8, p));              // zoom_out
#elif TRANSITION_TYPE == 11 // wipe: an edge crosses the frame, softness is half its width
    float soft = max(uParams.y, 0.0005);
    // A wide edge starts and ends outside the frame.
    float at = e + (2.0 * e - 1.0) * max(soft - 0.02, 0.0);
    c = mix(a, b, smoothstep(-soft, soft, at - along(uv, uParams.x)));
#elif TRANSITION_TYPE == 12 // circle_reveal
    float d = length((uv - 0.5) * vec2(uAspect, 1.0));
    float r = e * length(vec2(uAspect, 1.0)) * 0.5;
    float soft = max(uParams.x, 0.0005);
    r += (2.0 * e - 1.0) * max(soft - 0.005, 0.0);
    c = mix(b, a, smoothstep(-soft, soft, d - r));
#elif TRANSITION_TYPE == 13 // spin: turn and zoom out, then in
    float ang = e * 6.2831853 * uParams.x;
    float zoom = 1.0 + sin(3.14159 * p) * uParams.y;
    vec2 q = (uv - 0.5) * vec2(uAspect, 1.0) * zoom;
    q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang)) / vec2(uAspect, 1.0) + 0.5;
    bool inside = q.x >= 0.0 && q.y >= 0.0 && q.x <= 1.0 && q.y <= 1.0;
    vec4 from = inside ? texture(uFrom, q) : vec4(0.0, 0.0, 0.0, 1.0);
    vec4 to = inside ? texture(uTo, q) : vec4(0.0, 0.0, 0.0, 1.0);
    c = mix(from, to, smoothstep(0.4, 0.6, p));
#elif TRANSITION_TYPE == 14 // blur_dissolve
    float r = sin(3.14159 * p) * 0.03;
    vec4 sa = a;
    vec4 sb = b;
    for (int i = 0; i < 16; i++) {
      float ang = float(i) * 2.39996;
      vec2 o = vec2(cos(ang), sin(ang)) * sqrt((float(i) + 0.5) / 16.0) * r * vec2(1.0, uAspect);
      sa += texture(uFrom, uv + o);
      sb += texture(uTo, uv + o);
    }
    c = mix(sa, sb, e) / 17.0;
#elif TRANSITION_TYPE == 15 // glitch
    float burst = sin(3.14159 * p);
    float t = floor(p * 24.0);
    float rows = floor(uv.y * (8.0 + 20.0 * fract(sin(t * 12.9898) * 43758.5453)));
    float h = fract(sin(dot(vec2(rows, t), vec2(12.9898, 78.233))) * 43758.5453);
    vec2 q = vec2(uv.x + (h - 0.5) * 0.3 * burst * step(0.5, h), uv.y);
    float ca = 0.03 * burst;
    vec4 from = vec4(texture(uFrom, q + vec2(ca, 0.0)).r, texture(uFrom, q).g, texture(uFrom, q - vec2(ca, 0.0)).b, 1.0);
    vec4 to = vec4(texture(uTo, q + vec2(ca, 0.0)).r, texture(uTo, q).g, texture(uTo, q - vec2(ca, 0.0)).b, 1.0);
    c = p < 0.5 ? from : to;
#elif TRANSITION_TYPE == 16 // whip_pan: fast push with motion blur
    vec4 s = vec4(0.0);
    vec2 v = travel(uParams.x);
    vec2 blur = v * sin(3.14159 * p) * uParams.y;
    for (int i = -6; i <= 6; i++) {
      vec2 w = uv + float(i) / 6.0 * blur;
      s += along(w, uParams.x) > e ? texture(uFrom, w - v * e) : texture(uTo, w + v * (1.0 - e));
    }
    c = s / 13.0;
#elif TRANSITION_TYPE == 17 // flash: cut under a white flash
    float w = pow(1.0 - abs(2.0 * p - 1.0), 2.0);
    c = mix(p < 0.5 ? a : b, vec4(1.0), w);
#elif TRANSITION_TYPE == 20 // pass.cube: both clips are neighbouring faces of a turning cube
    float turn = e * 1.5707963 * (uParams.x < 0.0 ? -1.0 : 1.0);
    float back = sin(3.14159 * p) * 0.5;
    vec4 f = turned(uv, -turn, 1.0, back);
    vec4 g = turned(uv, (uParams.x < 0.0 ? -1.5707963 : 1.5707963) - turn, 1.0, back);
    vec4 near = vec4(0.0, 0.0, 0.0, 1.0);
    bool useTo = g.w > 0.5 && (f.w < 0.5 || g.z < f.z);
    if (useTo) near = vec4(texture(uTo, g.xy).rgb * (0.55 + 0.45 * abs(cos((1.0 - e) * 1.5707963))), 1.0);
    else if (f.w > 0.5) near = vec4(texture(uFrom, f.xy).rgb * (0.55 + 0.45 * abs(cos(e * 1.5707963))), 1.0);
    c = near;
#else
  c = mix(a, b, p);
#endif
  outColor = c;
}`;

export const TRANSITION_TYPES: Record<string, number> = {
  dissolve: 0,
  blur_dissolve: 14,
  spin: 13,
  glitch: 15,
  fade_black: 1,
  fade_white: 2,
  flash: 17,
  slide_left: 3,
  slide_right: 3,
  slide_up: 3,
  slide_down: 3,
  push_left: 7,
  whip_pan: 16,
  push_up: 7,
  zoom_in: 9,
  zoom_out: 10,
  wipe_left: 11,
  circle_reveal: 12,
  smooth_slide_up: 4,
  smooth_slide_down: 4,
  smooth_slide_left: 4,
  smooth_slide_right: 4,
  slide_bounce: 4,
  pan_left: 4,
  pan_right: 4,
  pan_up: 4,
  pan_down: 4,
  zoom_bounce: 5,
  in_and_out: 5,
  zoom_shake: 6,
  zoom_ripple: 8,
  "pass.cube": 20,
  // Its clips are smeared by core/render/effectRecipes.ts; here they only dissolve.
  "pass.smear": 0,
};

/** Transition ids drawn with their own shader (others fall back to a dissolve). */
export const NATIVE_TRANSITIONS = Object.keys(TRANSITION_TYPES).filter((id) => !id.startsWith("pass."));

export const BLEND_MODES: Record<string, number> = {
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
  colorDodge: 6,
  colorBurn: 7,
  softLight: 8,
  hardLight: 9,
  difference: 10,
  add: 11,
};

/** Effects and recipe passes (see core/render/effectRecipes.ts) drawn by effectShader (blur and glow also use the separable blur pass). */
export const EFFECT_TYPES: Record<string, number> = {
  vignette: 1,
  sharpen: 2,
  film_grain: 3,
  chromatic_aberration: 4,
  pixelate: 5,
  posterize: 6,
  mirror: 7,
  motion_blur: 8,
  zoom_blur: 9,
  tilt_shift: 10,
  glow: 11,
  light_leak: 13,
  vhs: 15,
  glitch: 16,
  halftone: 17,
  kaleidoscope: 18,
  fisheye: 19,
  denoise: 22,
  chroma_key: 23,
  "pass.transform": 30,
  "pass.reveal": 31,
  "pass.tile": 32,
  "pass.overlay": 33,
  "pass.rays": 34,
  "pass.particles": 35,
  "pass.echo": 36,
};

/** The second glow pass (adds the blurred highlights back). */
export const GLOW_ADD = 12;

/** Effects the compositor can draw today (blur is separable, the rest single-pass). */
export const SUPPORTED_EFFECTS = ["blur", ...Object.keys(EFFECT_TYPES).filter((id) => !id.startsWith("pass.")), ...Object.keys(EFFECT_RECIPES).filter((id) => !id.startsWith("pass."))];
export const SUPPORTED_SUBJECT_EFFECTS = Object.keys(SUBJECT_TYPES);

/**
 * HDR (PQ or HLG, BT.2020) to SDR (BT.709): decode to light, tone-map with the BT.2390 EETF in
 * PQ space on luminance (hue kept), convert the gamut, pull out-of-gamut colors toward grey,
 * then encode for a BT.1886 display. Reads 16-bit integer A, Y, Cb, Cr texels (FFmpeg's
 * ayuv64le, limited range; see Compositor.uploadHdr) and applies the BT.2020 matrix itself.
 */
export const HDR_FS = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform usampler2D uTex;
uniform int uTransfer; // 0 = PQ (SMPTE ST 2084), 1 = HLG (ARIB STD-B67)
uniform float uPeak;   // source peak, nits
out vec4 outColor;

const float SDR_WHITE = 203.0; // BT.2408 reference white
const vec3 Y2020 = vec3(0.2627, 0.6780, 0.0593);
const vec3 Y709 = vec3(0.2126, 0.7152, 0.0722);
// Linear BT.2020 -> BT.709 (column-major).
const mat3 TO709 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);

const float M1 = 0.1593017578125;
const float M2 = 78.84375;
const float C1 = 0.8359375;
const float C2 = 18.8515625;
const float C3 = 18.6875;

vec3 pqToNits(vec3 e) {
  vec3 p = pow(clamp(e, 0.0, 1.0), vec3(1.0 / M2));
  return 10000.0 * pow(max(p - C1, 0.0) / (C2 - C3 * p), vec3(1.0 / M1));
}
float nitsToPq(float nits) {
  float y = pow(clamp(nits / 10000.0, 0.0, 1.0), M1);
  return pow((C1 + C2 * y) / (1.0 + C3 * y), M2);
}
float pqToNits1(float e) { return pqToNits(vec3(e)).x; }

// HLG inverse OETF, then the OOTF for a 1000-nit display (system gamma 1.2).
vec3 hlgToNits(vec3 e) {
  const float a = 0.17883277;
  const float b = 0.28466892;
  const float c = 0.55991073;
  e = clamp(e, 0.0, 1.0);
  vec3 lo = e * e / 3.0;
  vec3 hi = (exp((e - c) / a) + b) / 12.0;
  vec3 scene = mix(lo, hi, step(vec3(0.5), e));
  float ys = max(dot(scene, Y2020), 1e-6);
  return 1000.0 * pow(ys, 0.2) * scene;
}

// BT.2390 EETF: maps [0, peak] nits onto [0, SDR_WHITE] with a hermite knee, in PQ space.
float eetf(float nits) {
  float srcMax = nitsToPq(uPeak);
  float e = nitsToPq(nits) / srcMax;
  float maxLum = nitsToPq(SDR_WHITE) / srcMax;
  float ks = 1.5 * maxLum - 0.5;
  if (e > ks) {
    float t = (e - ks) / (1.0 - ks);
    float t2 = t * t;
    float t3 = t2 * t;
    e = (2.0 * t3 - 3.0 * t2 + 1.0) * ks + (t3 - 2.0 * t2 + t) * (1.0 - ks) + (-2.0 * t3 + 3.0 * t2) * maxLum;
  }
  return pqToNits1(min(e, 1.0) * srcMax);
}

void main() {
  // 16-bit samples back to 10-bit code values, then limited range to Y' in [0, 1] and Cb, Cr in
  // [-0.5, 0.5], then BT.2020 non-constant luminance Y'CbCr to R'G'B'.
  vec3 ycc = vec3(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).gba) * (1023.0 / 65535.0);
  float yy = (ycc.x - 64.0) / 876.0;
  float cb = (ycc.y - 512.0) / 896.0;
  float cr = (ycc.z - 512.0) / 896.0;
  vec3 e = clamp(vec3(yy + 1.4746 * cr, yy - 0.164553 * cb - 0.571353 * cr, yy + 1.8814 * cb), 0.0, 1.0);
  vec3 nits = uTransfer == 0 ? pqToNits(e) : hlgToNits(e);
  float y = dot(nits, Y2020);
  vec3 mapped = y > 1e-4 ? nits * (eetf(y) / y) : nits;
  vec3 rgb = TO709 * (mapped / SDR_WHITE);
  // Out of gamut: blend toward grey of the same luminance until every channel fits.
  float l = clamp(dot(rgb, Y709), 0.0, 1.0);
  float k = 1.0;
  for (int i = 0; i < 3; i++) {
    if (rgb[i] > 1.0) k = min(k, (1.0 - l) / max(rgb[i] - l, 1e-6));
    if (rgb[i] < 0.0) k = min(k, l / max(l - rgb[i], 1e-6));
  }
  rgb = l + (rgb - l) * clamp(k, 0.0, 1.0);
  outColor = vec4(pow(clamp(rgb, 0.0, 1.0), vec3(1.0 / 2.4)), 1.0);
}`;
