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
vec2 mirrored(vec2 q) { return 1.0 - abs(1.0 - mod(q, 2.0)); }
// Fixed per pixel, 0..1: hides the steps of a wide blur.
float dither() { return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); }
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
#elif EFFECT_TYPE == 31 // reveal: progress, shape 0 line, 1 circle, 2 clock, 3 noise, 4 iris; radians, softness
    vec2 p = (vUv - 0.5) * vec2(aspect(), 1.0);
    float d; // 0 where the reveal starts .. 1 where it ends
    if (uParams.y < 0.5) {
      vec2 dir = vec2(cos(uParams.z), sin(uParams.z));
      float reach = 0.5 * (abs(dir.x) * aspect() + abs(dir.y));
      d = dot(p, dir) / reach * 0.5 + 0.5;
    } else if (uParams.y < 1.5) d = length(p) / (0.5 * length(vec2(aspect(), 1.0)));
    else if (uParams.y < 2.5) d = fract((atan(p.x, -p.y) - uParams.z) / TAU + 1.0);
    else if (uParams.y < 3.5) d = valueNoise(vUv * vec2(aspect(), 1.0) * 9.0);
    else {
      // Six blades around an opening that turns as they part.
      float a = mod(atan(p.y, p.x) - uParams.z, TAU / 6.0) - TAU / 12.0;
      d = length(p) * cos(a) / (0.5 * length(vec2(aspect(), 1.0)));
    }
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
#elif EFFECT_TYPE == 40 // tone: exposure stops, contrast, saturation, hue rad; params2 = lift, warmth
    vec3 rgb = unpremul(c) * exp2(uParams.x);
    float l = dot(rgb, LUMA);
    rgb = mix(vec3(l), rgb, uParams.z);
    if (abs(uParams.w) > 1e-4) {
      // Turned around the grey axis, so greys stay grey.
      vec3 k = vec3(0.57735);
      float cs = cos(uParams.w);
      rgb = rgb * cs + cross(k, rgb) * sin(uParams.w) + k * dot(k, rgb) * (1.0 - cs);
    }
    rgb = (rgb - 0.5) * (1.0 + uParams.y) + 0.5;
    rgb += vec3(0.1, 0.02, -0.1) * uParams2.y;
    rgb = uParams2.x + clamp(rgb, 0.0, 1.0) * (1.0 - uParams2.x);
    c.rgb = mix(c.rgb, clamp(rgb, 0.0, 1.0) * c.a, uAmount);
#elif EFFECT_TYPE == 41 // spin blur: radians turned
    vec2 p = (vUv - 0.5) * vec2(aspect(), 1.0);
    vec4 s = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      float a = uParams.x * ((float(i) + dither()) / 16.0 - 0.5);
      vec2 q = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)) / vec2(aspect(), 1.0) + 0.5;
      s += texture(uTex, mirrored(q));
    }
    c = s / 16.0;
#elif EFFECT_TYPE == 42 // scatter: progress, grain size, seed
    // The picture breaks into grains that shrink as the wind carries them off, one side first.
    vec2 unit = shortUv();
    float seed = uParams.z;
    vec2 p = vUv / unit;
    float noiseAt = valueNoise(p * 3.0 + seed);
    float late = clamp(vUv.x * 0.55 + noiseAt * 0.45, 0.0, 1.0);
    float go = clamp(uParams.x * 1.9 - late * 0.9, 0.0, 1.0);
    vec2 wind = vec2(-0.55, 0.28) + (vec2(valueNoise(p * 2.0 + 7.0), valueNoise(p * 2.0 + 19.0)) - 0.5) * 0.7;
    vec2 q = p - wind * go * go;
    vec2 cell = floor(q / uParams.y);
    vec2 mid = (cell + 0.5) * uParams.y;
    float own = hash(cell + seed);
    float left = clamp((1.0 - go) * (0.55 + 1.1 * own), 0.0, 1.0);
    float r = mix(0.0, 0.75, left) * uParams.y;
    float soft = length(uTexel / unit);
    float shown = go <= 0.0 ? 1.0 : mix(1.0, 1.0 - smoothstep(r - soft, r + soft, distance(q, mid)), smoothstep(0.0, 0.12, go)) * smoothstep(0.0, 0.1, left);
    vec4 grain = mix(sampleOr(q * unit, vec4(0.0)), sampleOr(mid * unit, vec4(0.0)), smoothstep(0.0, 0.35, go));
    c = grain * shown;
#elif EFFECT_TYPE == 43 // glitch burst: strength, phase
    float n = floor(uParams.y + 1e-3);
    float s = uParams.x;
    float rows = floor(vUv.y * (5.0 + 22.0 * hash(vec2(n, 7.0))));
    float moved = (hash(vec2(rows, n)) - 0.5) * 0.9 * s * step(1.0 - 0.75 * s, hash(vec2(rows * 1.7, n + 1.0)));
    vec2 block = floor(vUv * vec2(aspect(), 1.0) * 7.0);
    float torn = step(1.0 - 0.35 * s, hash(block + n * 3.7));
    vec2 uv = vec2(vUv.x + moved, vUv.y + torn * (hash(block.yx + n) - 0.5) * 0.3 * s);
    float ca = 0.05 * s * (0.4 + hash(vec2(n, 3.0)));
    vec4 mid = texture(uTex, fract(uv));
    vec4 r = texture(uTex, fract(uv + vec2(ca, 0.0)));
    vec4 b = texture(uTex, fract(uv - vec2(ca, 0.0)));
    c = vec4(r.r, mid.g, b.b, max(mid.a, max(r.a, b.a)));
    c.rgb *= 1.0 - 0.35 * s * step(0.5, fract(vUv.y / uTexel.y * 0.25 * min(1.0, uTexel.y * 1080.0)));
    c *= 1.0 - step(1.0 - 0.5 * s * s, hash(vec2(rows * 2.3, n + 5.0)));
#elif EFFECT_TYPE == 44 // glints: density, size, phase, threshold; params2 = rgb, seed
    vec2 g = vUv * vec2(aspect(), 1.0) * max(uParams.x, 1.0);
    float light = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 cell = floor(g) + vec2(float(x), float(y));
        // Every star has its own rhythm, and comes up elsewhere the next time.
        float round_ = uParams.z * (0.7 + 0.6 * hash(cell + uParams2.w + 3.3)) + hash(cell + uParams2.w + 11.9);
        float turn = floor(round_);
        vec2 at = cell + 0.15 + 0.7 * vec2(hash(cell + turn * 1.3 + uParams2.w), hash(cell.yx + turn * 2.1 + uParams2.w + 5.3));
        float on = pow(sin(3.14159 * fract(round_)), 3.0) * step(0.3, hash(cell + turn + uParams2.w + 31.0));
        if (on < 0.01) continue;
        if (uParams.w > 0.0) {
          vec2 uv = at / vec2(aspect(), 1.0) / max(uParams.x, 1.0);
          on *= smoothstep(uParams.w, min(1.0, uParams.w + 0.12), dot(textureLod(uTex, uv, 0.0).rgb, LUMA));
        }
        float r = uParams.y * (0.45 + 0.55 * hash(cell + uParams2.w + 23.1)) * (0.5 + 0.5 * on) * (uParams.w > 0.0 ? 1.5 : 1.0);
        vec2 d = abs(g - at) / max(r, 1e-3);
        // Four long points and a round heart.
        float thin = uParams.w > 0.0 ? 17.0 : 26.0;
        float star = max(0.0, 1.0 - d.x) * exp(-d.y * thin) + max(0.0, 1.0 - d.y) * exp(-d.x * thin) + exp(-dot(d, d) * 40.0) * 1.2 + exp(-dot(d, d) * 7.0) * (uParams.w > 0.0 ? 0.4 : 0.18);
        light += star * on;
      }
    }
    vec3 add = mix(uParams2.rgb, vec3(1.0), clamp(light - 0.7, 0.0, 1.0)) * min(light, 1.0) * uAmount * c.a;
    c.rgb = min(c.rgb + add - c.rgb * add / max(c.a, 1e-4), vec3(c.a));
#elif EFFECT_TYPE == 45 // flare: x, y, size; params2 = rgb
    vec2 k = vec2(aspect(), 1.0) / min(aspect(), 1.0);
    vec2 p = (vUv - 0.5) * k;
    vec2 at = (uParams.xy - 0.5) * k;
    float size = max(uParams.z, 0.05);
    float d = distance(p, at) / size;
    vec3 light = uParams2.rgb * (exp(-d * 4.5) * 0.9 + exp(-d * d * 260.0) * 1.2) + vec3(exp(-d * d * 420.0));
    // The streak a wide lens draws, and the glowing ring around the light.
    vec2 s = (p - at) / size;
    light += uParams2.rgb * exp(-abs(s.y) * 70.0) * exp(-abs(s.x) * 2.2) * 0.7;
    light += uParams2.rgb.gbr * exp(-pow((d - 0.36) * 26.0, 2.0)) * 0.22;
    // Reflections between the glass: discs on the line through the middle of the frame.
    for (int i = 0; i < 5; i++) {
      float f = float(i);
      float along = -0.35 - 0.33 * f + 0.9 * step(3.5, f) * 2.0;
      float r = (0.05 + 0.055 * hash(vec2(f, 2.0))) * size;
      float e = distance(p, at * along) / r;
      vec3 tint = mix(uParams2.rgb, hueColor(f * 70.0 + 20.0), 0.5);
      light += tint * (1.0 - smoothstep(0.85, 1.0, e)) * (0.09 + 0.14 * e * e);
    }
    light = clamp(light, 0.0, 1.0) * uAmount * c.a;
    c.rgb = min(c.rgb + light - c.rgb * light / max(c.a, 1e-4), vec3(c.a));
#elif EFFECT_TYPE == 46 // dust: phase, density
    float n = floor(uParams.x + 1e-3);
    vec2 p = vUv / shortUv();
    float dark = 0.0;
    float light = 0.0;
    for (int i = 0; i < 10; i++) {
      float f = float(i);
      if (f >= uParams.y) break;
      vec2 at = vec2(hash(vec2(f, n)), hash(vec2(n, f + 9.0))) / shortUv();
      float r = 0.002 + 0.006 * pow(hash(vec2(f + 3.0, n)), 3.0);
      vec2 d = p - at;
      // Bent a little, so the larger ones look like hairs.
      float a = TAU * hash(vec2(f + 5.0, n));
      d = vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
      d.x /= 1.0 + 5.0 * step(0.75, hash(vec2(f + 7.0, n)));
      d.y += d.x * d.x * 30.0;
      float speck = 1.0 - smoothstep(r * 0.6, r, length(d));
      if (mod(f, 3.0) < 1.5) light = max(light, speck); else dark = max(dark, speck);
    }
    // A scratch that runs for a while and then jumps.
    float run = floor(n / 9.0);
    float sx = hash(vec2(run, 41.0)) + (hash(vec2(n, 43.0)) - 0.5) * 0.002;
    float scratch = step(0.45, hash(vec2(run, 47.0))) * (1.0 - smoothstep(0.0004, 0.0012, abs(vUv.x - sx) / shortUv().x)) * (0.3 + 0.7 * noise1(vUv.y * 9.0 + n)) * step(0.01, uParams.y);
    c.rgb = mix(c.rgb, vec3(c.a), clamp(light * 0.8 + scratch * 0.4, 0.0, 1.0) * uAmount);
    c.rgb *= 1.0 - dark * 0.75 * uAmount;
#elif EFFECT_TYPE == 47 // frame: layout 0 border, 1 blur, 2 tall, 3 short; size, radius; params2 = rgb; uAux the blurred picture
    vec2 full = vec2(aspect(), 1.0) / min(aspect(), 1.0) * 0.5; // half the frame, with the short side 1 long
    vec2 p = (vUv - 0.5) * full * 2.0;
    vec2 box = full - (1.0 - uParams.y) * 0.5;
    float zoom = 1.0;
    if (uParams.x < 1.5) {
      if (uParams.x > 0.5) box = full * uParams.y;
      // The whole picture, filling its smaller place.
      zoom = max(box.x / full.x, box.y / full.y);
    } else if (uParams.x < 2.5) box = vec2(min(full.y * 1.125, full.x * 1.3) * 0.5, full.y * uParams.y);
    else box = vec2(full.x * uParams.y, min(full.x / 1.3, full.y * 0.68));
    float radius = uParams.z * min(box.x, box.y);
    vec2 q = abs(p) - box + radius;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    float px = length(uTexel / shortUv()) * 0.7;
    vec4 back = vec4(uParams2.rgb, 1.0);
    if (uParams.x > 0.5 && uParams.x < 1.5) {
      // Enlarged and darkened, so the picture stands out from its own blur.
      back = texture(uAux, (vUv - 0.5) * 0.85 + 0.5);
      back.rgb *= 0.72 * (1.0 - 0.45 * exp(-max(sd, 0.0) * 22.0));
    }
    vec4 inner = texture(uTex, p / zoom / (full * 2.0) + 0.5);
    c = mix(c, mix(inner, back, smoothstep(-px, px, sd)), uAmount);
#elif EFFECT_TYPE == 48 // film gate: phase. The strip runs along the long side, its holes beside the picture.
    vec2 full = vec2(aspect(), 1.0) / min(aspect(), 1.0) * 0.5;
    vec2 p = (vUv - 0.5) * full * 2.0;
    bool wide = full.x > full.y;
    vec2 f = wide ? full.yx : full;
    vec2 s = wide ? p.yx : p;
    vec2 box = vec2(f.x - 0.115, f.y - 0.035);
    float px = length(uTexel / shortUv()) * 0.7;
    vec2 q = abs(s) - box + 0.03;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.03;
    float pitch = f.y * 2.0 / max(1.0, floor(f.y * 2.0 / 0.115));
    vec2 h = vec2(abs(s.x) - f.x + 0.058, (fract(s.y / pitch + uParams.x) - 0.5) * pitch);
    vec2 e = abs(h) - vec2(0.029, 0.021) + 0.009;
    float hole = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.009;
    vec3 strip = vec3(0.035, 0.028, 0.024) + 0.012 * hash(floor(vUv / uTexel / 2.0));
    strip = mix(vec3(0.93, 0.9, 0.84), strip, smoothstep(-px, px, hole));
    float zoom = max(box.x / f.x, box.y / f.y);
    vec4 inner = texture(uTex, p / zoom / (full * 2.0) + 0.5);
    inner.rgb *= 1.0 - 0.5 * exp(min(sd, 0.0) * 45.0);
    c = mix(c, mix(inner, vec4(strip, 1.0), smoothstep(-px, px, sd)), uAmount);
#elif EFFECT_TYPE == 49 // grid: columns, rows, gap, mirror; params2.x = zoom 1 the whole grid .. 0 one cell
    vec2 n = max(floor(uParams.xy + 0.5), 1.0);
    vec2 focus = floor(n * 0.5);
    // One cell grows by the same factor every moment, and loses its gap on the way.
    vec2 size = pow(n, vec2(uParams2.x));
    vec2 corner = mix(focus / n, vec2(0.0), (size - 1.0) / max(n - 1.0, 1e-3));
    vec2 g = (corner + vUv * size / n) * n;
    vec2 id = floor(clamp(g, vec2(0.0), n - 1e-3));
    vec2 f = g - id;
    vec2 cellPx = 1.0 / (uTexel * size);              // a cell in pixels
    vec2 gap = vec2(uParams.z * uParams2.x * min(cellPx.x, cellPx.y)) / cellPx;
    vec2 inner = (f - 0.5) / (1.0 - gap) + 0.5;
    vec2 off = min(inner, 1.0 - inner) * cellPx;
    // Filled like "cover": a cell of another shape shows the middle of the picture.
    float shape = n.y / n.x;
    vec2 uv = (inner - 0.5) * mix(vec2(1.0), shape > 1.0 ? vec2(1.0, 1.0 / shape) : vec2(shape, 1.0), uParams2.x);
    if (uParams.w > 0.5) uv *= 1.0 - 2.0 * mod(id, 2.0);
    float shown = gap.x + gap.y > 0.0 ? clamp(min(off.x, off.y) + 0.5, 0.0, 1.0) : 1.0;
    c = mix(c, textureLod(uTex, uv + 0.5, 0.0) * shown + vec4(0.0, 0.0, 0.0, 1.0 - shown), uAmount);
#elif EFFECT_TYPE == 50 // strips: count, gap
    bool wide = aspect() >= 1.0;
    vec2 v = wide ? vUv : vUv.yx;
    float n = max(floor(uParams.x + 0.5), 1.0);
    float id = min(floor(v.x * n), n - 1.0);
    float f = v.x * n - id;
    float away = id - floor(n * 0.5);
    if (mod(abs(away), 2.0) > 0.5) f = 1.0 - f;
    vec2 q = vec2(0.5 + (f - 0.5) / n, v.y);
    float edge = min(f, 1.0 - f) * (wide ? 1.0 / uTexel.x : 1.0 / uTexel.y) / n - uParams.y / uTexel.y * 0.5 * (wide ? 1.0 : aspect());
    vec4 s = textureLod(uTex, wide ? q : q.yx, 0.0);
    if (uParams.y > 0.0) s = mix(vec4(0.0, 0.0, 0.0, 1.0), s, clamp(edge + 0.5, 0.0, 1.0));
    c = mix(c, s, uAmount);
#elif EFFECT_TYPE == 51 // cards: layout 0 stack, 1 popups, 2 clones; progress; params2 = rgb of the borders
    vec2 full = vec2(aspect(), 1.0) / min(aspect(), 1.0) * 0.5;
    vec2 p = (vUv - 0.5) * full * 2.0;
    float go = uParams.y;
    float px = length(uTexel / shortUv()) * 0.7;
    vec4 o = c;
    if (uParams.x < 1.5) {
      if (uParams.x < 0.5) o.rgb *= mix(1.0, 0.28, clamp(go * 2.5, 0.0, 1.0));
      for (int i = 0; i < 4; i++) {
        float f = float(i);
        vec2 at; float size; float turn; float on = 1.0;
        if (uParams.x < 0.5) {
          // Deepest first; the last one is the clip itself.
          float deep = 3.0 - f;
          float side = mod(deep, 2.0) < 0.5 ? -1.0 : 1.0;
          at = vec2(side * 0.045, -0.035) * deep * go;
          size = mix(1.0, 0.74, go);
          turn = side * deep * 0.055 * go;
          on = deep < 0.5 ? 1.0 : clamp(go * 8.0, 0.0, 1.0);
        } else {
          float own = clamp(go * 4.0 * 1.15 - f * 1.05, 0.0, 1.0);
          float grown = own >= 1.0 ? 1.0 : 1.0 + 2.70158 * pow(own - 1.0, 3.0) + 1.70158 * pow(own - 1.0, 2.0);
          at = vec2(mod(f, 2.0) < 0.5 ? -0.48 : 0.48, f < 1.5 ? -0.5 : 0.46) * full + (vec2(hash(vec2(f, 1.0)), hash(vec2(f, 2.0))) - 0.5) * 0.08;
          size = 0.4 * max(grown, 0.0);
          turn = (hash(vec2(f, 3.0)) - 0.5) * 0.3;
          on = step(0.001, own);
        }
        if (on <= 0.0 || size <= 0.001) continue;
        vec2 d = p - at;
        d = vec2(d.x * cos(turn) + d.y * sin(turn), d.y * cos(turn) - d.x * sin(turn)) / size;
        float rim = uParams.x < 0.5 ? 0.022 * clamp(go * 4.0, 0.0, 1.0) : 0.03;
        vec2 q = abs(d) - full;
        float sd = max(q.x, q.y) * size;
        float shade = uParams.x < 0.5 ? clamp(go * 4.0, 0.0, 1.0) : 1.0;
        o.rgb *= 1.0 - 0.45 * shade * on * exp(-max(sd, 0.0) * 30.0);
        vec4 card = textureLod(uTex, d / (full * 2.0) + 0.5, 0.0);
        card = mix(card, vec4(uParams2.rgb, 1.0), smoothstep(-px, px, sd + rim * size) * step(0.001, rim));
        o = mix(o, card, (1.0 - smoothstep(-px, px, sd)) * on);
      }
    } else {
      // The clip in the middle, smaller and darker copies of it stepping out to both sides.
      o.rgb *= mix(1.0, 0.18, go);
      vec2 way = aspect() >= 1.0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      for (int i = 0; i < 5; i++) {
        float deep = i < 4 ? float(2 - i / 2) : 0.0;
        float side = i < 4 ? (i % 2 == 0 ? -1.0 : 1.0) : 0.0;
        float size = mix(1.0, 0.66 * pow(0.78, deep), go);
        vec2 d = (p - way * side * deep * 0.36 * full * go * 1.1) / size;
        vec2 q = abs(d) - full;
        float sd = max(q.x, q.y) * size;
        o.rgb *= 1.0 - 0.4 * go * exp(-max(sd, 0.0) * 25.0);
        vec4 copy = textureLod(uTex, d / (full * 2.0) + 0.5, 0.0);
        copy.rgb *= 1.0 - 0.28 * deep;
        o = mix(o, copy, 1.0 - smoothstep(-px, px, sd));
      }
    }
    c = mix(c, o, uAmount);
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

export const SUBJECT_TYPES: Record<string, number> = {
  background_blur: 1,
  subject_glow: 2,
  outline: 3,
  // The passes of the cutout recipes (core/render/effectRecipes.ts), one program each: CUTOUT_FS.
  "subject.inner_glow": 4,
  "subject.rays": 5,
  "subject.sparkles": 6,
  "subject.scribble": 7,
  "subject.move": 8,
  "subject.clones": 9,
  "subject.echo": 10,
  "subject.negative": 11,
  "subject.amplify": 12,
};
/** Helpers of the passes above. */
export const CUTOUT_HOLE = 20;
export const CUTOUT_CENTER = 21;
export const CUTOUT_MOVED_MASK = 22;
/** How many earlier moments of the subject a color echo shows. */
export const ECHOES = 3;

export const cutoutShader = (type: number) => `#version 300 es
#define CUTOUT_TYPE ${type}
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uBlurTex;  // the background without the subject, blurred (premultiplied)
uniform sampler2D uMask;
uniform sampler2D uMaskBlur;
uniform sampler2D uCenter;   // one pixel: the middle of the subject
uniform sampler2D uEcho0;
uniform sampler2D uEcho1;
uniform sampler2D uEcho2;
uniform vec3 uColor;
uniform float uAmount;
uniform vec4 uParams;
uniform float uRotation;
uniform float uAspect;       // width over height
in vec2 vUv;
out vec4 outColor;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float maskAt(vec2 uv) { return clamp(textureLod(uMask, uv, 0.0).r, 0.0, 1.0); }
float softAt(vec2 uv) { return textureLod(uMaskBlur, uv, 0.0).r; }
// One short side of the picture, in uv.
vec2 shortUv() { return uAspect > 1.0 ? vec2(1.0 / uAspect, 1.0) : vec2(1.0, uAspect); }
vec3 screen(vec3 base, vec3 add) { return base + add - base * add; }
// Where a point of the moved subject comes from: uParams = scale, x, y.
vec2 before(vec2 uv) {
  vec2 center = texture(uCenter, vec2(0.5)).xy;
  vec2 p = (uv - center) / shortUv() - uParams.yz;
  float c = cos(-uRotation);
  float s = sin(-uRotation);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) / max(uParams.x, 0.01);
  // A subject cut off by the frame keeps reaching its edge.
  return clamp(center + p * shortUv(), 0.0, 1.0);
}
vec3 turnHue(vec3 c, float a) {
  vec3 k = vec3(0.57735);
  return clamp(c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a)), 0.0, 1.0);
}
void main() {
  vec4 c = texture(uTex, vUv);
  float m = maskAt(vUv);
#if CUTOUT_TYPE == 4 // inner glow
  float rim = m * smoothstep(0.0, 0.55, 1.0 - softAt(vUv));
  c.rgb = screen(c.rgb, uColor * rim * uAmount * c.a);
#elif CUTOUT_TYPE == 5 // rays: length, phase
  vec2 center = texture(uCenter, vec2(0.5)).xy;
  vec2 dir = vUv - center;
  vec2 round_ = dir / shortUv();
  float start = hash(gl_FragCoord.xy);
  float light = 0.0;
  for (int i = 0; i < 24; i++) {
    float at = (float(i) + start) / 24.0;
    light += maskAt(vUv - dir * at * uParams.x) * (1.0 - at * 0.55);
  }
  light = min(1.0, light / 11.0);
  float angle = atan(round_.y, round_.x);
  // Around the circle without a seam.
  vec2 ring = vec2(cos(angle), sin(angle));
  float streak = valueNoise(ring * 7.0 + uParams.y * 0.6 + 9.0) * 0.55 + valueNoise(ring * 19.0 - uParams.y * 0.9 + 40.0) * 0.45;
  light *= 0.12 + 1.15 * smoothstep(0.3, 0.72, streak);
  c.rgb = screen(c.rgb, uColor * light * (1.0 - m) * uAmount * c.a);
#elif CUTOUT_TYPE == 6 // sparkles: density, size, phase
  vec2 cells = uParams.x / shortUv();
  vec2 g = vUv * cells;
  float light = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 cell = floor(g) + vec2(float(x), float(y));
      float turns = uParams.z * (0.7 + 0.6 * hash(cell + 3.3)) + hash(cell + 11.9);
      float turn = floor(turns);
      vec2 at = cell + vec2(hash(cell + turn * 1.3), hash(cell.yx + turn * 2.1 + 5.3));
      float near = softAt(at / cells);
      float on = pow(sin(3.14159 * fract(turns)), 1.2) * smoothstep(0.02, 0.12, near) * (1.0 - smoothstep(0.6, 0.9, near));
      if (on < 0.01) continue;
      float r = uParams.y * (0.5 + 0.8 * hash(cell + 23.1)) * (0.5 + 0.5 * on);
      vec2 d = abs(g - at) / max(r, 1e-3);
      light += (max(0.0, 1.0 - d.x) * exp(-d.y * 13.0) + max(0.0, 1.0 - d.y) * exp(-d.x * 13.0) + exp(-dot(d, d) * 30.0) * 1.3 + exp(-dot(d, d) * 5.0) * 0.3) * on;
    }
  }
  c.rgb = screen(c.rgb, mix(uColor, vec3(1.0), clamp(light - 0.7, 0.0, 1.0)) * min(light, 1.0) * uAmount * c.a);
#elif CUTOUT_TYPE == 7 // scribble: half width of a line in short sides, drawing number
  float ink = 0.0;
  vec2 unit = shortUv();
  for (int i = 0; i < 3; i++) {
    float n = float(i);
    vec2 p = vUv / unit;
    vec2 seed = vec2(n * 17.3 + uParams.y * 5.7, n * 9.1 + uParams.y * 3.3);
    vec2 off = (vec2(valueNoise(p * 9.0 + seed), valueNoise(p * 9.0 + seed + 40.0)) - 0.5) * 0.05;
    vec2 q = vUv + off * unit;
    float level = 0.34 - 0.13 * n;
    const float e = 0.004;
    float here = softAt(q);
    vec2 slope = vec2(softAt(q + vec2(e, 0.0) * unit) - here, softAt(q + vec2(0.0, e) * unit) - here) / e;
    float away = abs(here - level) / max(length(slope), 1.0);
    // The pen presses harder in some places, and lifts in a few.
    float press = 0.55 + 0.75 * valueNoise(p * 6.0 + seed + 80.0);
    float lift = smoothstep(0.16, 0.26, valueNoise(p * 5.0 + seed + 120.0));
    float w = uParams.x * press;
    ink = max(ink, (1.0 - smoothstep(w, w * 1.25 + 0.0012, away)) * lift);
  }
  c = mix(c, vec4(uColor, 1.0) * c.a, ink * uAmount);
#elif CUTOUT_TYPE == 8 // move: scale, x, y
  vec4 fill = texture(uBlurTex, vUv);
  float gone = smoothstep(0.02, 0.3, max(m, softAt(vUv))) * smoothstep(0.004, 0.02, fill.a);
  vec4 behind = mix(c, vec4(fill.rgb / max(fill.a, 0.004), 1.0) * c.a, gone);
  vec2 q = before(vUv);
  outColor = mix(behind, texture(uTex, q), maskAt(q));
  return;
#elif CUTOUT_TYPE == 9 // clones: distance between them in short sides
  vec4 o = c;
  for (int i = 3; i >= 1; i--) {
    float n = float(i);
    vec2 off = vec2(uParams.x * n, 0.0) * shortUv();
    vec3 tint = turnHue(uColor, (n - 1.0) * 0.7);
    for (int side = -1; side <= 1; side += 2) {
      vec2 q = vUv - off * float(side);
      if (q.x < 0.0 || q.x > 1.0) continue;
      vec4 copy = texture(uTex, q);
      vec3 shade = tint * (0.45 + 0.75 * dot(copy.rgb, LUMA));
      c = mix(c, vec4(min(shade, vec3(1.0)), 1.0) * c.a, maskAt(q) * (1.0 - 0.17 * n) * uAmount * smoothstep(0.0, 0.03, abs(uParams.x)));
    }
  }
  c = mix(c, o, m);
#elif CUTOUT_TYPE == 10 // color echo
  vec4 o = c;
  vec2 center = texture(uCenter, vec2(0.5)).xy;
  for (int i = 2; i >= 0; i--) {
    float n = float(i) + 1.0;
    // Each echo is a little larger, so it also shows around a subject that stands still.
    vec2 q = center + (vUv - center) / (1.0 + 0.075 * n);
    float was = i == 0 ? texture(uEcho0, q).r : i == 1 ? texture(uEcho1, q).r : texture(uEcho2, q).r;
    vec3 tint = turnHue(uColor, n * 2.0944 - 2.0944);
    c.rgb = mix(c.rgb, tint * (0.5 + 0.5 * dot(c.rgb, LUMA)) * c.a, was * (0.85 - 0.15 * n) * uAmount);
  }
  c = mix(c, o, m);
#elif CUTOUT_TYPE == 11 // negative
  c.rgb = mix(c.rgb, vec3(c.a) - c.rgb, m * uAmount);
#elif CUTOUT_TYPE == 12 // amplify: strength
  float k = uParams.x * uAmount;
  vec3 v = c.a > 1e-4 ? c.rgb / c.a : vec3(0.0);
  vec3 strong = (v - 0.45) * (1.0 + 0.28 * k) + 0.47;
  strong = mix(vec3(dot(strong, LUMA)), strong, 1.0 + 0.08 * k);
  vec3 quiet = mix(vec3(dot(v, LUMA)), v, 1.0 - 0.4 * min(k, 1.5)) * (1.0 - 0.22 * min(k, 1.5));
  c.rgb = clamp(mix(quiet, strong, m), 0.0, 1.0) * c.a;
#elif CUTOUT_TYPE == ${CUTOUT_HOLE} // the background alone
  c *= 1.0 - smoothstep(0.02, 0.3, max(m, softAt(vUv)));
#elif CUTOUT_TYPE == ${CUTOUT_CENTER} // the middle of the mask
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 24; y++) for (int x = 0; x < 24; x++) {
    vec2 q = (vec2(float(x), float(y)) + 0.5) / 24.0;
    sum += vec3(q, 1.0) * maskAt(q);
  }
  c = vec4(sum.z > 0.5 ? sum.xy / sum.z : vec2(0.5), 0.0, 1.0);
#elif CUTOUT_TYPE == ${CUTOUT_MOVED_MASK} // the mask of the moved subject
  c = vec4(vec3(maskAt(before(vUv))), 1.0);
#endif
  outColor = c;
}`;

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
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
// Smooth noise, -1..1.
float noise(vec2 q) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y) * 2.0 - 1.0;
}
float luma(vec4 v) { return dot(v.rgb, vec3(0.2126, 0.7152, 0.0722)); }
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
#elif TRANSITION_TYPE == 18 // exposure: bright parts burn out first, then everything
  float peak = pow(1.0 - abs(2.0 * p - 1.0), 1.5) * uParams.x;
  vec4 s = mix(a, b, smoothstep(0.45, 0.55, p));
  float burn = smoothstep(1.0 - min(peak, 1.0), 1.3 - min(peak, 1.0), luma(s)) * min(peak, 1.0);
  c = vec4(min(s.rgb * (1.0 + peak * 2.5) + burn + 0.55 * peak * peak * peak, 1.0), 1.0);
#elif TRANSITION_TYPE == 19 // flare: a lens flare crosses the frame and hides the cut
  float peak = sin(3.14159 * p);
  float glow = peak * peak * uParams.x;
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  vec2 sun = vec2(mix(-0.75, 0.75, p) * uAspect, -0.16);
  vec2 d = m - sun;
  float r = length(d);
  vec3 light = vec3(1.0, 0.86, 0.62) * (0.11 / (r * r * 3.0 + 0.07));
  light += vec3(1.0, 0.62, 0.3) * exp(-abs(d.y) * 26.0) * exp(-abs(d.x) * 1.3) * 0.9;
  // Reflections on the other side of the lens.
  for (int i = 1; i <= 3; i++) {
    float size = 0.05 + 0.04 * float(i);
    float ghost = length(m + sun * (0.35 * float(i)));
    light += mix(vec3(0.5, 0.8, 1.0), vec3(1.0, 0.5, 0.7), float(i) / 3.0) * smoothstep(size, size * 0.8, ghost) * 0.16;
  }
  c = vec4(1.0 - (1.0 - mix(a, b, smoothstep(0.4, 0.6, p)).rgb) * (1.0 - min(light * glow, 1.0)), 1.0);
#elif TRANSITION_TYPE == 21 // light_wipe: a beam of light crosses the frame and leaves the next clip behind it
  float wide = 0.05 + uParams.y * 0.2;
  float at = e * (1.0 + 6.0 * wide) - 3.0 * wide;
  float d = at - along(uv, uParams.x) + noise(uv * vec2(3.0, 5.0) + p * 2.0) * 0.03;
  float beam = exp(-d * d / (wide * wide));
  vec3 light = mix(vec3(1.0, 0.45, 0.15), vec3(1.0, 0.95, 0.85), beam) * beam * 1.25;
  c = vec4(1.0 - (1.0 - mix(a, b, smoothstep(-0.03, 0.03, d)).rgb) * (1.0 - min(light, 1.0)), 1.0);
#elif TRANSITION_TYPE == 22 // blink: eyelids close over this clip and open on the next
  float open = smoothstep(0.0, 1.0, abs(2.0 * p - 1.0));
  float x = uv.x * 2.0 - 1.0;
  float lid = open * (1.3 - 0.65 * x * x * (1.0 - open * open)) - 0.06 * (1.0 - open);
  float seen = smoothstep(0.0, 0.1, lid - abs(uv.y * 2.0 - 1.0) + 0.06 * open);
  c = vec4((p < 0.5 ? a : b).rgb * seen * mix(0.75, 1.0, open), 1.0);
#elif TRANSITION_TYPE == 23 // flicker: jumps between both clips, more and more to the next
  float n = floor(p * uParams.x);
  float late = n / max(uParams.x - 1.0, 1.0);
  float flash = n < 0.5 || late > 0.999 ? 1.0 : 0.75 + 0.6 * hash(vec2(n, 3.0));
  bool next = late > 0.999 || (n > 0.5 && (mod(n, 2.0) > 0.5 ? late > 0.12 : late > 0.7));
  c = vec4(min((next ? b : a).rgb * flash, 1.0), 1.0);
#elif TRANSITION_TYPE == 24 // iris: x softness, y how stretched the oval is, z 1 when it closes
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  vec2 corner = vec2(uAspect, 1.0) * 0.5;
  vec2 squeeze = uAspect > 1.0 ? vec2(1.0 / uParams.y, 1.0) : vec2(1.0, 1.0 / uParams.y);
  float d = length(m * squeeze) / length(corner * squeeze);
  float soft = max(uParams.x, 0.002);
  float at = (uParams.z > 0.5 ? 1.0 - e : e) * (1.0 + 2.0 * soft) - soft;
  float inside = smoothstep(-soft, soft, at - d);
  c = uParams.z > 0.5 ? mix(b, a, inside) : mix(a, b, inside);
#elif TRANSITION_TYPE == 25 // clock_wipe: a hand turns clockwise from the top
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  float turn = fract(atan(m.x, -m.y) / 6.2831853 + 1.0);
  float soft = max(uParams.x * 0.5, 0.0015);
  c = mix(a, b, smoothstep(-soft, soft, e * (1.0 + 2.0 * soft) - soft - turn));
#elif TRANSITION_TYPE == 27 // swirl: this clip twists into a vortex that unwinds into the next
  float peak = 1.0 - abs(2.0 * p - 1.0);
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  float near = max(1.0 - length(m) / (0.5 * length(vec2(uAspect, 1.0))), 0.0);
  float turn = peak * peak * near * near * 11.0 * uParams.x;
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * m / vec2(uAspect, 1.0) + 0.5;
  c = mix(texture(uFrom, mirrored(q)), texture(uTo, mirrored(q)), smoothstep(0.35, 0.65, p));
#elif TRANSITION_TYPE == 28 // checkerboard: tiles turn over, every other one later
  vec2 tiles = vec2(uParams.x, max(1.0, floor(uParams.x / uAspect + 0.5)));
  if (uAspect < 1.0) tiles = vec2(max(1.0, floor(uParams.x * uAspect + 0.5)), uParams.x);
  vec2 cell = floor(uv * tiles);
  float wait = mod(cell.x + cell.y, 2.0) * 0.3 + (cell.x + 0.5) / tiles.x * 0.3;
  float t = smoothstep(0.0, 1.0, clamp((p - wait) / 0.4, 0.0, 1.0));
  float flat_ = abs(cos(3.14159 * t));
  vec2 q = fract(uv * tiles);
  q.x = (q.x - 0.5) / max(flat_, 0.001) + 0.5;
  vec4 face = inFrame(q) ? (t < 0.5 ? texture(uFrom, (cell + q) / tiles) : texture(uTo, (cell + q) / tiles)) : vec4(0.03, 0.03, 0.04, 1.0);
  c = vec4(face.rgb * mix(0.55, 1.0, flat_), 1.0);
#elif TRANSITION_TYPE == 29 // slideshow: the clips shrink to photos on a strip that runs past
  float away = smoothstep(0.0, 0.25, p) * (1.0 - smoothstep(0.75, 1.0, p));
  float size = 1.0 - 0.3 * away;
  float at = smoothstep(0.12, 0.88, p) * 3.0;
  vec2 m = (uv - 0.5) / size;
  c = vec4(mix(a, b, smoothstep(0.2, 0.8, p)).rgb * 0.12 + 0.03, 1.0);
  float step_ = 1.0 + 0.12 * away;
  float nearest = clamp(floor(at + m.x / step_ + 0.5), 0.0, 3.0);
  float off = nearest - at;
  // Photos narrow as they leave the middle, as if turning away.
  float turned_ = mix(1.0, cos(min(abs(off), 1.0) * 1.1), away);
  vec2 q = vec2((m.x - off * step_) / turned_, m.y) + 0.5;
  if (inFrame(q)) {
    vec2 edge = min(q, 1.0 - q) * vec2(uAspect, 1.0);
    float border = 0.022 * away;
    vec4 photo = mod(nearest, 2.0) < 0.5 ? texture(uFrom, q) : texture(uTo, q);
    c = min(edge.x, edge.y) < border ? vec4(0.96, 0.95, 0.93, 1.0) : photo;
    c.rgb *= mix(1.0, turned_, 0.6);
  }
#elif TRANSITION_TYPE == 30 // pixel: this clip breaks into blocks, the next one comes out of them
  float peak = 1.0 - abs(2.0 * p - 1.0);
  float size = peak * peak * uParams.x * 0.16;
  vec2 q = uv;
  if (size > 0.004) {
    vec2 cell = size / vec2(uAspect, 1.0);
    q = clamp((floor((uv - 0.5) / cell) + 0.5) * cell + 0.5, 0.0, 1.0);
  }
  c = mix(texture(uFrom, q), texture(uTo, q), smoothstep(0.4, 0.6, p));
#elif TRANSITION_TYPE == 31 // ripple: rings of water spread from the middle and bring the next clip
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  float d = length(m);
  float front = p * 1.5 * length(vec2(uAspect, 1.0)) * 0.5;
  float ring = exp(-pow((d - front) / 0.28, 2.0)) * sin(3.14159 * p);
  vec2 q = uv + m / max(d, 1e-4) * sin((d - front) * 42.0) * ring * 0.045 * uParams.x * smoothstep(0.0, 0.06, d) / vec2(uAspect, 1.0);
  c = mix(texture(uFrom, mirrored(q)), texture(uTo, mirrored(q)), smoothstep(-0.12, 0.12, front - d - 0.12 + 0.24 * p));
  c.rgb *= 1.0 + 0.35 * ring * cos((d - front) * 42.0) * uParams.x;
#elif TRANSITION_TYPE == 32 // rotate_warp: both clips turn the same way, the edges lagging behind
  float before = min(p * 2.0, 1.0);
  float after = max(p * 2.0 - 1.0, 0.0);
  float rush = before * before * before;
  float settle = pow(1.0 - after, 3.0);
  float peak = 1.0 - abs(2.0 * p - 1.0);
  vec2 m = (uv - 0.5) * vec2(uAspect, 1.0);
  float d = length(m);
  float mixed = smoothstep(0.42, 0.58, p);
  float shift = dither();
  vec4 sa = vec4(0.0);
  vec4 sb = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    float smear = (float(i) + shift - 6.0) / 12.0 * 0.35 * peak * peak * uParams.x;
    float ta = (-1.9 * rush * (1.0 - 0.6 * d)) * uParams.x + smear;
    float tb = (1.9 * settle * (1.0 - 0.6 * d)) * uParams.x + smear;
    if (mixed < 1.0) sa += texture(uFrom, mirrored(mat2(cos(ta), sin(ta), -sin(ta), cos(ta)) * m * (1.0 - 0.35 * rush) / vec2(uAspect, 1.0) + 0.5));
    if (mixed > 0.0) sb += texture(uTo, mirrored(mat2(cos(tb), sin(tb), -sin(tb), cos(tb)) * m * (1.0 - 0.35 * settle) / vec2(uAspect, 1.0) + 0.5));
  }
  c = mix(sa, sb, mixed) / 12.0;
#elif TRANSITION_TYPE == 33 // scanner: a bright bar reads the frame; just behind it the next clip is still lines
  float d = e * 1.5 - 0.25 - along(uv, uParams.x);
  float fresh = smoothstep(0.24, 0.0, d) * step(0.0, d);
  float line = step(0.5, fract(along(uv, uParams.x) * 90.0));
  vec3 next = mix(b.rgb, vec3(0.25, 1.0, 0.85) * (luma(b) * 1.1 + 0.05) * (0.45 + 0.55 * line), fresh * 0.85);
  vec3 beam = vec3(0.35, 1.0, 0.9) * (exp(-abs(d) * 28.0) * 1.4 * uParams.y + exp(-abs(d) * 260.0));
  c = vec4(min((d > 0.0 ? next : a.rgb) + beam, 1.0), 1.0);
#elif TRANSITION_TYPE == 34 // pan_around: the camera turns past both clips on the inside of a drum
  float peak = sin(3.14159 * p);
  float x = uv.x * 2.0 - 1.0;
  float y = (uv.y - 0.5) * (1.0 - 0.28 * peak * (1.0 - x * x)) + 0.5;
  float bent = (x + 0.22 * peak * x * (x * x - 1.0)) * 0.5 + 0.5;
  float shift = dither();
  vec4 s = vec4(0.0);
  for (int i = 0; i < 20; i++) {
    float at = e * 3.0 + bent + ((float(i) + shift) / 20.0 - 0.5) * uSpeed * uParams.x;
    float n = clamp(floor(at), 0.0, 3.0);
    vec2 q = vec2(at - n, y);
    s += mod(n, 2.0) < 0.5 ? texture(uFrom, mirrored(q)) : texture(uTo, mirrored(q));
  }
  c = s / 20.0;
#elif TRANSITION_TYPE == 35 // stretch: this clip is pulled out like rubber, the next one snaps back. y = 1 for up and down
  float before = min(p * 2.0, 1.0);
  float pull = 1.0 + 7.0 * uParams.x * before * before * before;
  float left_ = 1.0 - uSettle;
  // Past the end it only squeezes a little.
  float back = left_ > 0.0 ? 1.0 + 7.0 * uParams.x * left_ : 1.0 + 0.35 * left_;
  float mixed = smoothstep(0.42, 0.58, p);
  float peak = 1.0 - abs(2.0 * p - 1.0);
  float along_ = uParams.y > 0.5 ? uv.y : uv.x;
  float shift = dither();
  vec4 sa = vec4(0.0);
  vec4 sb = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    float o = ((float(i) + shift) / 8.0 - 0.5) * 0.08 * peak * peak;
    float qa = (along_ - 0.5 + o) / pull + 0.5;
    float qb = (along_ - 0.5 + o) / back + 0.5;
    if (mixed < 1.0) sa += texture(uFrom, mirrored(uParams.y > 0.5 ? vec2(uv.x, qa) : vec2(qa, uv.y)));
    if (mixed > 0.0) sb += texture(uTo, mirrored(uParams.y > 0.5 ? vec2(uv.x, qb) : vec2(qb, uv.y)));
  }
  c = mix(sa, sb, mixed) / 8.0;
#elif TRANSITION_TYPE == 36 // datamosh: blocks of this clip are dragged along while the next one breaks through
  float peak = sin(3.14159 * p);
  vec2 cells = vec2(floor(18.0 * uAspect + 0.5), 18.0);
  vec2 cell = floor(uv * cells);
  vec2 centre = (cell + 0.5) / cells;
  // Dragged the way the picture changes around the block, plus a slow drift.
  vec2 o = 1.5 / cells;
  vec2 slope = vec2(
    luma(texture(uTo, centre + vec2(o.x, 0.0))) - luma(texture(uTo, centre - vec2(o.x, 0.0))),
    luma(texture(uTo, centre + vec2(0.0, o.y))) - luma(texture(uTo, centre - vec2(0.0, o.y))));
  vec2 drag = slope * 0.35 + vec2(noise(centre * 4.0 + 7.0), noise(centre * 4.0 + 31.0)) * 0.22;
  drag *= uParams.x * smoothstep(0.0, 0.8, p);
  vec4 old = texture(uFrom, mirrored(uv - drag));
  // Colour lags behind brightness, as in a broken video file.
  vec4 stain = texture(uFrom, mirrored(centre - drag * 1.5));
  old.rgb = mix(old.rgb, stain.rgb + luma(old) - luma(stain), 0.5 * peak * min(uParams.x, 1.0));
  vec2 late = drag * (1.0 - p) * 1.5;
  vec4 fresh = texture(uTo, mirrored(uv + late));
  float order = 0.5 + 0.28 * noise(centre * 5.0) + 0.22 * (hash(cell) - 0.5);
  c = mix(old, fresh, smoothstep(0.0, 0.12, p * 1.24 - 0.06 - order * 0.94));
  c = p > 0.97 ? mix(c, b, (p - 0.97) / 0.03) : c;
#elif TRANSITION_TYPE == 37 // morph: shapes flow toward where the other clip is brighter or darker, while the two blend
  // Measured at the corners of a coarse grid and blended between them, so it bends the picture without tearing it.
  vec2 cells = vec2(floor(7.0 * uAspect + 0.5), 7.0);
  vec2 g = uv * cells;
  vec2 f = fract(g);
  f = f * f * (3.0 - 2.0 * f);
  vec2 flow = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 step_ = vec2(float(i % 2), float(i / 2));
    vec2 q = clamp((floor(g) + step_) / cells, 0.0, 1.0);
    vec2 o = 0.8 / cells;
    vec2 slope = vec2(
      luma(texture(uTo, mirrored(q + vec2(o.x, 0.0)))) - luma(texture(uFrom, mirrored(q + vec2(o.x, 0.0)))) - luma(texture(uTo, mirrored(q - vec2(o.x, 0.0)))) + luma(texture(uFrom, mirrored(q - vec2(o.x, 0.0)))),
      luma(texture(uTo, mirrored(q + vec2(0.0, o.y)))) - luma(texture(uFrom, mirrored(q + vec2(0.0, o.y)))) - luma(texture(uTo, mirrored(q - vec2(0.0, o.y)))) + luma(texture(uFrom, mirrored(q - vec2(0.0, o.y)))));
    vec2 w = mix(1.0 - f, f, step_);
    flow += slope * w.x * w.y;
  }
  flow = flow * 0.16 + vec2(noise(uv * 3.0 + 3.0), noise(uv * 3.0 + 19.0)) * 0.08;
  flow *= uParams.x;
  c = mix(texture(uFrom, mirrored(uv - flow * e)), texture(uTo, mirrored(uv + flow * (1.0 - e))), smoothstep(0.25, 0.75, p));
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
  exposure: 18,
  flare: 19,
  light_wipe: 21,
  blink: 22,
  flicker: 23,
  wipe_up: 11,
  wipe_down: 11,
  wipe_right: 11,
  circle_in: 24,
  oval_in: 24,
  oval_out: 24,
  clock_wipe: 25,
  reveal: 11,
  cube: 20,
  swirl: 27,
  checkerboard: 28,
  slideshow: 29,
  pixel: 30,
  ripple: 31,
  rotate_warp: 32,
  scanner_horizontal: 33,
  scanner_vertical: 33,
  pan_around: 34,
  horizontal_stretch: 35,
  vertical_stretch: 35,
  datamosh: 36,
  morph: 37,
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
  "pass.tone": 40,
  "pass.spin_blur": 41,
  "pass.scatter": 42,
  "pass.glitch": 43,
  "pass.glints": 44,
  "pass.flare": 45,
  "pass.dust": 46,
  "pass.frame": 47,
  "pass.film_gate": 48,
  "pass.grid": 49,
  "pass.strips": 50,
  "pass.cards": 51,
};

/** The second glow pass (adds the blurred highlights back). */
export const GLOW_ADD = 12;

/** Effects the compositor can draw today (blur is separable, the rest single-pass). */
export const SUPPORTED_EFFECTS = ["blur", ...Object.keys(EFFECT_TYPES).filter((id) => !id.startsWith("pass.")), ...Object.keys(EFFECT_RECIPES).filter((id) => !id.startsWith("pass.") && !EFFECT_RECIPES[id].passes.some((p) => p.effect?.startsWith("subject.")))];
export const SUPPORTED_SUBJECT_EFFECTS = [...Object.keys(SUBJECT_TYPES), ...Object.keys(EFFECT_RECIPES).filter((id) => EFFECT_RECIPES[id].passes.some((p) => p.effect?.startsWith("subject.")))].filter((id) => !id.startsWith("subject."));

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
