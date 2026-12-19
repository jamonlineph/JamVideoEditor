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
    } else if (uMaskType == 4) {
      sd = abs(p.y) - uMaskHalf.y;
    } else if (uMaskType == 5) {
      // Heart SDF
      vec2 q = (p / max(uMaskHalf, vec2(0.001))) * vec2(1.15, -1.15);
      q.y += 0.25;
      sd = (q.x * q.x + pow(q.y - sqrt(max(0.0, abs(q.x))), 2.0) - 0.6) * min(uMaskHalf.x, uMaskHalf.y) * 0.5;
    } else if (uMaskType == 6) {
      // 5-point Star SDF
      vec2 q = p / max(uMaskHalf, vec2(0.001));
      float ang = atan(q.y, q.x) + 1.5708;
      float r = length(q);
      float sector = 1.25664;
      float a = abs(mod(ang, sector) - sector * 0.5);
      float edgeR = mix(0.45, 1.0, cos(a * 2.5));
      sd = (r - edgeR) * min(uMaskHalf.x, uMaskHalf.y);
    } else if (uMaskType == 7) {
      // Diamond SDF
      vec2 q = abs(p / max(uMaskHalf, vec2(0.001)));
      sd = (q.x + q.y - 1.0) * min(uMaskHalf.x, uMaskHalf.y) * 0.7;
    } else {
      // Filmstrip (horizontal cinema frame bar)
      sd = abs(p.y) - uMaskHalf.y * 0.52;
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
#elif EFFECT_TYPE == 14 // flash: Hz
    float pulse = uParams.x > 0.0 ? pow(0.5 + 0.5 * cos(TAU * uParams.x * uSeconds), 12.0) : 0.0;
    c.rgb = mix(c.rgb, vec3(c.a), pulse * uAmount);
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
#elif EFFECT_TYPE == 20 // camera shake: strength 0..1, Hz
    float t = uSeconds * max(uParams.y, 0.1);
    float s = uParams.x * uAmount;
    vec2 off = vec2(noise1(t) - 0.5, noise1(t + 31.7) - 0.5) * s * 0.08;
    float zoom = 1.0 + s * 0.09;
    c = texture(uTex, (vUv - 0.5) / zoom + 0.5 + off / zoom);
#elif EFFECT_TYPE == 21 // zoom pulse: strength 0..1, Hz
    float pulse = uParams.y > 0.0 ? pow(0.5 + 0.5 * cos(TAU * uParams.y * uSeconds), 4.0) : 0.0;
    c = texture(uTex, (vUv - 0.5) / (1.0 + uParams.x * 0.3 * pulse * uAmount) + 0.5);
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
#elif EFFECT_TYPE == 24 // halation: threshold, amount
    vec3 accH = vec3(0.0);
    float tw = 0.0;
    for (int i = -6; i <= 6; i++) {
      for (int j = -1; j <= 1; j++) {
        vec2 o = vec2(float(i) * 3.0, float(j) * 5.0) * uTexel;
        vec3 s = unpremul(texture(uTex, vUv + o));
        float hi = smoothstep(uParams.x, min(1.0, uParams.x + 0.2), dot(s, LUMA));
        float w = exp(-float(i * i) / 14.0);
        accH += s * hi * w;
        tw += w;
      }
    }
    vec3 halo = (accH / tw) * vec3(1.45, 0.38, 0.14) * (uParams.y * 1.4) * uAmount;
    c.rgb = min(c.rgb + halo * c.a, vec3(c.a));
#elif EFFECT_TYPE == 25 // anamorphic flare: threshold, hue deg
    vec3 streak = vec3(0.0);
    for (int i = -12; i <= 12; i++) {
      vec3 s = unpremul(texture(uTex, vUv + vec2(float(i) * 0.012, 0.0)));
      float hi = smoothstep(uParams.x, 1.0, dot(s, LUMA));
      streak += hi * exp(-abs(float(i)) / 5.5) * hueColor(uParams.y);
    }
    c.rgb = min(c.rgb + streak * 0.16 * uAmount * c.a, vec3(c.a));
#elif EFFECT_TYPE == 26 // starburst: threshold, length 0..1
    vec3 star = vec3(0.0);
    for (int d = 0; d < 3; d++) {
      float a = float(d) * 1.0472 + 0.35;
      vec2 dir = vec2(cos(a), sin(a)) * shortUv() * (0.012 + uParams.y * 0.02);
      for (int i = -6; i <= 6; i++) {
        vec3 s = unpremul(texture(uTex, vUv + dir * float(i)));
        float hi = smoothstep(uParams.x, 1.0, dot(s, LUMA));
        star += s * hi * exp(-abs(float(i)) / 2.6);
      }
    }
    c.rgb = min(c.rgb + star * 0.06 * uAmount * c.a, vec3(c.a));
#elif EFFECT_TYPE == 27 // super_8: scratches 0..1, flicker 0..1
    float f = floor(uSeconds * 18.0);
    vec2 weave = vec2(noise1(f * 1.7) - 0.5, noise1(f * 2.3 + 9.0) - 0.5) * 0.008 * uAmount;
    vec2 uv = clamp(vUv + weave, 0.0, 1.0);
    vec4 b8 = texture(uTex, uv);
    vec3 col = unpremul(b8);
    // Warm vintage Kodak-like fade
    col = mix(col, vec3(dot(col, LUMA)), 0.18);
    col *= vec3(1.06, 0.99, 0.85);
    col = col * 0.88 + 0.06;
    float flick = 1.0 + (noise1(uSeconds * 14.0) - 0.5) * 0.28 * uParams.y;
    col *= flick;
    float scratchX = hash(vec2(f, 11.0));
    float scratch = step(0.992, 1.0 - abs(uv.x - scratchX)) * step(0.35, hash(vec2(f, 4.0))) * uParams.x;
    col += scratch * 0.55;
    float dust = step(0.9985, hash(floor(uv * 220.0) + f)) * uParams.x;
    col *= 1.0 - dust * 0.7;
    float vig = 1.0 - smoothstep(0.5, 1.15, distance(vUv, vec2(0.5)) * 1.45) * 0.45;
    c = mix(c, vec4(clamp(col * vig, 0.0, 1.0) * b8.a, b8.a), uAmount);
#elif EFFECT_TYPE == 28 // crt: curvature 0..1, scanlines 0..1
    vec2 q = vUv * 2.0 - 1.0;
    float k = uParams.x * 0.28;
    q *= 1.0 + k * dot(q, q);
    vec2 uv = q * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { c = vec4(0.0, 0.0, 0.0, 1.0); }
    else {
      float ca = 0.0025;
      vec3 rgbC = vec3(texture(uTex, uv + vec2(ca, 0.0)).r, texture(uTex, uv).g, texture(uTex, uv - vec2(ca, 0.0)).b);
      float scan = 1.0 - uParams.y * 0.32 * (0.5 + 0.5 * sin(uv.y / uTexel.y * 1.6));
      float triad = 1.0 - uParams.y * 0.1 * (0.5 + 0.5 * sin(uv.x / uTexel.x * 2.1));
      float vig = 1.0 - smoothstep(0.65, 1.35, length(q)) * 0.4;
      c = mix(c, vec4(clamp(rgbC * scan * triad * vig, 0.0, 1.0), 1.0), uAmount);
    }
#elif EFFECT_TYPE == 29 // thermal: contrast 0..1
    float l = dot(unpremul(c), LUMA);
    l = clamp((l - 0.5) * (0.8 + uParams.x * 1.2) + 0.5, 0.0, 1.0);
    vec3 heat = mix(vec3(0.06, 0.02, 0.35), vec3(0.05, 0.45, 0.85), smoothstep(0.0, 0.28, l));
    heat = mix(heat, vec3(0.85, 0.15, 0.45), smoothstep(0.25, 0.58, l));
    heat = mix(heat, vec3(1.0, 0.65, 0.05), smoothstep(0.55, 0.82, l));
    heat = mix(heat, vec3(1.0, 0.98, 0.85), smoothstep(0.8, 1.0, l));
    c = mix(c, vec4(heat * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 30 // night_vision: noise 0..1
    float l = dot(unpremul(c), LUMA);
    float n = (hash(vUv * 512.0 + uTime) - 0.5) * uParams.x * 0.35;
    float scan = 0.9 + 0.1 * sin(vUv.y / uTexel.y * 1.5);
    float vig = 1.0 - smoothstep(0.55, 1.05, distance(vUv, vec2(0.5)) * 1.4) * 0.75;
    vec3 nv = vec3(0.18, 1.0, 0.32) * clamp(pow(l, 0.75) * 1.25 + n, 0.0, 1.0) * scan * vig;
    c = mix(c, vec4(nv * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 31 // negative: contrast 0..1
    vec3 inv = 1.0 - unpremul(c);
    inv = clamp((inv - 0.5) * (0.8 + uParams.x * 0.8) + 0.5, 0.0, 1.0);
    c = mix(c, vec4(inv * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 32 // comic / cel shade: levels, edge 0..1
    vec3 base = unpremul(c);
    float lv = max(uParams.x, 2.0);
    vec3 poster = floor(base * lv + 0.5) / lv;
    float lx = dot(unpremul(texture(uTex, vUv + vec2(uTexel.x, 0.0))), LUMA) - dot(unpremul(texture(uTex, vUv - vec2(uTexel.x, 0.0))), LUMA);
    float ly = dot(unpremul(texture(uTex, vUv + vec2(0.0, uTexel.y))), LUMA) - dot(unpremul(texture(uTex, vUv - vec2(0.0, uTexel.y))), LUMA);
    float ink = smoothstep(0.08, 0.24, length(vec2(lx, ly))) * uParams.y;
    c = mix(c, vec4(poster * (1.0 - ink * 0.92) * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 33 // neon_edges: hue deg, threshold 0..1
    float lx = dot(unpremul(texture(uTex, vUv + vec2(uTexel.x * 1.5, 0.0))), LUMA) - dot(unpremul(texture(uTex, vUv - vec2(uTexel.x * 1.5, 0.0))), LUMA);
    float ly = dot(unpremul(texture(uTex, vUv + vec2(0.0, uTexel.y * 1.5))), LUMA) - dot(unpremul(texture(uTex, vUv - vec2(0.0, uTexel.y * 1.5))), LUMA);
    float e = smoothstep(uParams.y * 0.4, uParams.y * 0.4 + 0.18, length(vec2(lx, ly)));
    vec3 neon = hueColor(uParams.x) * e * 1.45;
    c = mix(c, vec4(clamp(unpremul(c) * 0.15 + neon, 0.0, 1.0) * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 34 // wave: amount 0..1, speed
    float t = uSeconds * uParams.y;
    vec2 w = vec2(sin(vUv.y * 18.0 + t * 2.2), cos(vUv.x * 14.0 + t * 1.8)) * uParams.x * 0.025 * uAmount;
    c = texture(uTex, clamp(vUv + w, 0.0, 1.0));
#elif EFFECT_TYPE == 35 // swirl: amount 0..1, radius 0..1
    vec2 p = (vUv - 0.5) * vec2(aspect(), 1.0);
    float dist = length(p);
    float rad = max(uParams.y * 0.8, 0.05);
    float f = max(0.0, 1.0 - dist / rad);
    float ang = f * f * uParams.x * 4.2 * uAmount;
    vec2 q = vec2(p.x * cos(ang) - p.y * sin(ang), p.x * sin(ang) + p.y * cos(ang)) / vec2(aspect(), 1.0) + 0.5;
    c = texture(uTex, clamp(q, 0.0, 1.0));
#elif EFFECT_TYPE == 36 // grid_mirror: tiles 2..4
    float tiles = floor(max(2.0, min(4.0, uParams.x)) + 0.5);
    vec2 uv = fract(vUv * tiles);
    c = mix(c, texture(uTex, uv), uAmount);
#elif EFFECT_TYPE == 37 // handheld: amount 0..1, speed
    float t = uSeconds * max(uParams.y, 0.1);
    float s = uParams.x * uAmount;
    vec2 off = vec2(sin(t * 1.3) * 0.6 + sin(t * 2.7) * 0.4, cos(t * 1.1) * 0.7 + sin(t * 2.1) * 0.3) * s * 0.025;
    float rot = sin(t * 0.9) * s * 0.03;
    float zoom = 1.0 + s * 0.08;
    vec2 p = (vUv - 0.5) / zoom;
    p = vec2(p.x * cos(rot) - p.y * sin(rot), p.x * sin(rot) + p.y * cos(rot)) + 0.5 + off;
    c = texture(uTex, clamp(p, 0.0, 1.0));
#elif EFFECT_TYPE == 38 // tv_static: amount 0..1
    float f = floor(uSeconds * 30.0);
    float snow = hash(floor(vUv / (uTexel * 2.0)) + f * 3.17);
    float band = step(0.92, hash(vec2(floor(vUv.y * 24.0), f)));
    c = mix(c, vec4(vec3(mix(snow, 1.0, band * 0.35)) * c.a, c.a), uParams.x * uAmount * 0.85);
#elif EFFECT_TYPE == 39 // rgb_echo: amount 0..1, angle rad
    vec2 d = vec2(cos(uParams.y), sin(uParams.y)) * uParams.x * 0.035 * uAmount;
    vec4 e1 = texture(uTex, clamp(vUv - d, 0.0, 1.0));
    vec4 e2 = texture(uTex, clamp(vUv - d * 2.0, 0.0, 1.0));
    vec3 outRgb = unpremul(c) * 0.6 + vec3(e1.r, c.g, e2.b) * 0.45;
    c = vec4(clamp(outRgb, 0.0, 1.0) * c.a, c.a);
#elif EFFECT_TYPE == 40 // spin_blur: amount 0..1
    vec2 p = vUv - 0.5;
    vec4 accS = vec4(0.0);
    float maxA = uParams.x * 0.22 * uAmount;
    for (int i = -6; i <= 6; i++) {
      float a = maxA * float(i) / 6.0;
      vec2 q = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)) + 0.5;
      accS += texture(uTex, clamp(q, 0.0, 1.0));
    }
    c = accS / 13.0;
#elif EFFECT_TYPE == 41 // sunbeams: angle rad, amount 0..1
    vec2 dir = vec2(cos(uParams.x), sin(uParams.x));
    float ray = 0.0;
    for (int i = 0; i < 12; i++) {
      vec2 sUv = clamp(vUv - dir * (float(i) * 0.03), 0.0, 1.0);
      float l = dot(unpremul(texture(uTex, sUv)), LUMA);
      ray += smoothstep(0.55, 1.0, l) * (1.0 - float(i) / 12.0);
    }
    c.rgb = min(c.rgb + vec3(1.0, 0.92, 0.72) * (ray / 12.0) * uParams.y * 1.4 * uAmount * c.a, vec3(c.a));
#elif EFFECT_TYPE == 42 // duotone: shadowHue, highlightHue
    float l = dot(unpremul(c), LUMA);
    vec3 sh = hueColor(uParams.x) * 0.55;
    vec3 hi = mix(hueColor(uParams.y), vec3(1.0), 0.22);
    c = mix(c, vec4(mix(sh, hi, smoothstep(0.05, 0.95, l)) * c.a, c.a), uAmount);
#elif EFFECT_TYPE == 43 // bloom_mist: threshold, softness
    vec3 mist = vec3(0.0);
    float tw = 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996;
      float r = sqrt((float(i) + 0.5) / 16.0) * (0.015 + uParams.y * 0.04) * shortUv().x * 1080.0;
      vec2 o = vec2(cos(a), sin(a)) * uTexel * r;
      vec3 s = unpremul(texture(uTex, clamp(vUv + o, 0.0, 1.0)));
      float hi = smoothstep(uParams.x, min(1.0, uParams.x + 0.35), dot(s, LUMA));
      mist += s * hi;
      tw += 1.0;
    }
    vec3 col = 1.0 - (1.0 - unpremul(c)) * (1.0 - (mist / tw) * uAmount * 0.9);
    c = vec4(clamp(col, 0.0, 1.0) * c.a, c.a);
#elif EFFECT_TYPE == 44 // color_vignette: uParams = color rgb, softness
    float d = distance(vUv, vec2(0.5)) * 1.41421;
    float soft = mix(0.2, 0.9, uParams.w);
    float m = smoothstep(1.0 - soft, 1.0, d) * uAmount;
    c.rgb = mix(c.rgb, uParams.rgb * c.a, m * 0.85);
#elif EFFECT_TYPE == 45 // skin_smooth: amount 0..1
    vec3 rgb = unpremul(c);
    vec2 cc = toCbCr(rgb);
    // Warm skin-tone chroma mask
    float skin = 1.0 - smoothstep(0.04, 0.16, distance(cc, vec2(-0.07, 0.13)));
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    for (int y = -2; y <= 2; y++) {
      for (int x = -2; x <= 2; x++) {
        vec3 s = unpremul(texture(uTex, vUv + vec2(float(x), float(y)) * uTexel * 2.2));
        float w = exp(-float(x * x + y * y) / 5.0) * exp(-dot(s - rgb, s - rgb) / 0.045);
        acc += s * w;
        wsum += w;
      }
    }
    c = vec4(mix(rgb, acc / wsum, skin * uParams.x * uAmount) * c.a, c.a);
#elif EFFECT_TYPE == 46 // datamosh: amount 0..1, blockSize px
    float f = floor(uSeconds * 12.0);
    vec2 blk = uTexel * max(uParams.y, 4.0);
    vec2 cell = floor(vUv / blk);
    float active = step(0.62 - uParams.x * 0.35, hash(cell + f * 1.7));
    vec2 smear = (vec2(hash(cell * 1.3 + f), hash(cell * 2.1 - f)) - 0.5) * 0.18 * uParams.x * active * uAmount;
    c = mix(c, texture(uTex, clamp(vUv + smear, 0.0, 1.0)), active * uAmount);
#endif
  outColor = c;
}`;

/** Effects limited to a subject mask: 1 background_blur, 2 subject_glow, 3 outline, 4 subject_color_pop, 5 subject_censor. */
export const SUBJECT_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uBlurTex;
uniform sampler2D uMask;
uniform sampler2D uMaskBlur;
uniform int uType;
uniform vec3 uColor;
uniform float uAmount;
uniform vec2 uTexel;
uniform float uSize;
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
  } else if (uType == 3) {
    float g = texture(uMaskBlur, vUv).r;
    float ring = smoothstep(0.02, 0.12, g) * (1.0 - smoothstep(0.35, 0.6, m)) * uAmount;
    outColor = mix(c, vec4(uColor, 1.0), ring);
  } else if (uType == 4) {
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 bg = mix(vec3(l), c.rgb, clamp(uColor.r, 0.0, 1.0));
    outColor = mix(c, mix(vec4(bg, c.a), c, m), uAmount);
  } else {
    vec2 cell = max(uTexel * max(uSize, 4.0), vec2(0.002));
    vec4 pix = texture(uTex, (floor(vUv / cell) + 0.5) * cell);
    outColor = mix(c, mix(c, pix, m), uAmount);
  }
}`;

export const SUBJECT_TYPES: Record<string, number> = {
  background_blur: 1,
  subject_glow: 2,
  outline: 3,
  subject_color_pop: 4,
  subject_censor: 5,
};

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
in vec2 vUv;
out vec4 outColor;

void main() {
  float p = uProgress;
  float e = p * p * (3.0 - 2.0 * p);
  vec2 uv = vUv;
  vec4 a = texture(uFrom, uv);
  vec4 b = texture(uTo, uv);
  vec4 c;
#if TRANSITION_TYPE == 1
  c = p < 0.5 ? mix(a, vec4(0.0, 0.0, 0.0, 1.0), p * 2.0) : mix(vec4(0.0, 0.0, 0.0, 1.0), b, p * 2.0 - 1.0);
#elif TRANSITION_TYPE == 2
  c = p < 0.5 ? mix(a, vec4(1.0), p * 2.0) : mix(vec4(1.0), b, p * 2.0 - 1.0);
#elif TRANSITION_TYPE == 3
  c = uv.x >= 1.0 - e ? texture(uTo, uv - vec2(1.0 - e, 0.0)) : a;                  // slide_left
#elif TRANSITION_TYPE == 4
  c = uv.x < e ? texture(uTo, uv + vec2(1.0 - e, 0.0)) : a;                          // slide_right
#elif TRANSITION_TYPE == 5
  c = uv.y >= 1.0 - e ? texture(uTo, uv - vec2(0.0, 1.0 - e)) : a;                  // slide_up
#elif TRANSITION_TYPE == 6
  c = uv.y < e ? texture(uTo, uv + vec2(0.0, 1.0 - e)) : a;                          // slide_down
#elif TRANSITION_TYPE == 7
  c = uv.x < 1.0 - e ? texture(uFrom, uv + vec2(e, 0.0)) : texture(uTo, uv - vec2(1.0 - e, 0.0)); // push_left
#elif TRANSITION_TYPE == 8
  c = uv.y < 1.0 - e ? texture(uFrom, uv + vec2(0.0, e)) : texture(uTo, uv - vec2(0.0, 1.0 - e)); // push_up
#elif TRANSITION_TYPE == 9
  c = mix(texture(uFrom, (uv - 0.5) / (1.0 + e) + 0.5), b, smoothstep(0.2, 0.8, p));             // zoom_in
#elif TRANSITION_TYPE == 10
  c = mix(a, texture(uTo, (uv - 0.5) / (2.0 - e) + 0.5), smoothstep(0.2, 0.8, p));              // zoom_out
#elif TRANSITION_TYPE == 11
  c = mix(a, b, smoothstep(-0.02, 0.02, uv.x - (1.0 - e)));                                      // wipe_left
#elif TRANSITION_TYPE == 12 // circle_reveal
    float d = length((uv - 0.5) * vec2(uAspect, 1.0));
    float r = e * length(vec2(uAspect, 1.0)) * 0.5;
    c = mix(b, a, smoothstep(-0.005, 0.005, d - r));
#elif TRANSITION_TYPE == 13 // spin: turn and zoom out, then in
    float ang = e * 6.2831853;
    float zoom = 1.0 + sin(3.14159 * p) * 1.4;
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
    float blur = sin(3.14159 * p) * 0.12;
    for (int i = -6; i <= 6; i++) {
      vec2 w = uv + vec2(float(i) / 6.0 * blur, 0.0);
      s += w.x < 1.0 - e ? texture(uFrom, w + vec2(e, 0.0)) : texture(uTo, w - vec2(1.0 - e, 0.0));
    }
    c = s / 13.0;
#elif TRANSITION_TYPE == 17 // flash: cut under a white flash
    float w = pow(1.0 - abs(2.0 * p - 1.0), 2.0);
    c = mix(p < 0.5 ? a : b, vec4(1.0), w);
#elif TRANSITION_TYPE == 18 // whip_pan_right
    vec4 s = vec4(0.0);
    float blur = sin(3.14159 * p) * 0.12;
    for (int i = -6; i <= 6; i++) {
      vec2 w = uv + vec2(float(i) / 6.0 * blur, 0.0);
      s += w.x > e ? texture(uFrom, w - vec2(e, 0.0)) : texture(uTo, w + vec2(1.0 - e, 0.0));
    }
    c = s / 13.0;
#elif TRANSITION_TYPE == 19 // whip_pan_up
    vec4 s = vec4(0.0);
    float blur = sin(3.14159 * p) * 0.12;
    for (int i = -6; i <= 6; i++) {
      vec2 w = uv + vec2(0.0, float(i) / 6.0 * blur);
      s += w.y < 1.0 - e ? texture(uFrom, w + vec2(0.0, e)) : texture(uTo, w - vec2(0.0, 1.0 - e));
    }
    c = s / 13.0;
#elif TRANSITION_TYPE == 20 // whip_pan_down
    vec4 s = vec4(0.0);
    float blur = sin(3.14159 * p) * 0.12;
    for (int i = -6; i <= 6; i++) {
      vec2 w = uv + vec2(0.0, float(i) / 6.0 * blur);
      s += w.y > e ? texture(uFrom, w - vec2(0.0, e)) : texture(uTo, w + vec2(0.0, 1.0 - e));
    }
    c = s / 13.0;
#elif TRANSITION_TYPE == 21 // zoom_blur_in
    float s = sin(3.14159 * p) * 0.25;
    vec4 sa = vec4(0.0), sb = vec4(0.0);
    for (int i = 0; i < 10; i++) {
      float z = 1.0 + s * float(i) / 9.0;
      sa += texture(uFrom, (uv - 0.5) / (z + e * 0.6) + 0.5);
      sb += texture(uTo, (uv - 0.5) / (1.0 + (1.0 - e) * 0.6 + s * float(i) / 9.0) + 0.5);
    }
    c = mix(sa, sb, e) / 10.0;
#elif TRANSITION_TYPE == 22 // zoom_blur_out
    float s = sin(3.14159 * p) * 0.25;
    vec4 sa = vec4(0.0), sb = vec4(0.0);
    for (int i = 0; i < 10; i++) {
      float z = 1.0 + s * float(i) / 9.0;
      sa += texture(uFrom, (uv - 0.5) * (1.0 + e * 0.6) / z + 0.5);
      sb += texture(uTo, (uv - 0.5) * (1.0 + (1.0 - e) * 0.6) / z + 0.5);
    }
    c = mix(sa, sb, e) / 10.0;
#elif TRANSITION_TYPE == 23 // pull_in (zoom + micro shake)
    float shake = sin(p * 42.0) * sin(3.14159 * p) * 0.018;
    vec2 q = (uv - 0.5) / (1.0 + sin(3.14159 * p) * 0.35) + 0.5 + vec2(shake, -shake * 0.6);
    c = mix(texture(uFrom, clamp(q, 0.0, 1.0)), texture(uTo, clamp(q, 0.0, 1.0)), smoothstep(0.35, 0.65, p));
#elif TRANSITION_TYPE == 24 || TRANSITION_TYPE == 25 // rotate_cw / rotate_ccw
    float dir = (TRANSITION_TYPE == 24) ? 1.0 : -1.0;
    float ang = dir * sin(3.14159 * p) * 1.5708;
    vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
    q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang)) / vec2(uAspect, 1.0) + 0.5;
    c = p < 0.5 ? texture(uFrom, clamp(q, 0.0, 1.0)) : texture(uTo, clamp(q, 0.0, 1.0));
#elif TRANSITION_TYPE == 26 // flip_3d (horizontal card flip)
    float scaleX = max(0.01, abs(cos(p * 3.14159)));
    float qx = (uv.x - 0.5) / scaleX + 0.5;
    float qy = (uv.y - 0.5) * (1.0 + (1.0 - scaleX) * 0.12) + 0.5;
    if (qx < 0.0 || qx > 1.0 || qy < 0.0 || qy > 1.0) c = vec4(0.0, 0.0, 0.0, 1.0);
    else c = p < 0.5 ? texture(uFrom, vec2(qx, qy)) : texture(uTo, vec2(qx, qy));
#elif TRANSITION_TYPE == 27 // cube_3d
    if (uv.x < 1.0 - e) {
      float fx = uv.x / max(1.0 - e, 0.001);
      float fy = (uv.y - 0.5) / mix(1.0, 0.78, e * fx) + 0.5;
      c = (fy < 0.0 || fy > 1.0) ? vec4(0.0, 0.0, 0.0, 1.0) : texture(uFrom, vec2(fx, fy)) * mix(1.0, 0.55, e);
    } else {
      float bx = (uv.x - (1.0 - e)) / max(e, 0.001);
      float by = (uv.y - 0.5) / mix(0.78, 1.0, bx + e * (1.0 - bx)) + 0.5;
      c = (by < 0.0 || by > 1.0) ? vec4(0.0, 0.0, 0.0, 1.0) : texture(uTo, vec2(bx, by)) * mix(0.55, 1.0, e);
    }
#elif TRANSITION_TYPE == 28 // light_leak_wipe
    float glow = exp(-pow((uv.x - e) * 3.8, 2.0)) * sin(3.14159 * p);
    vec4 base = mix(a, b, smoothstep(-0.18, 0.18, e - uv.x));
    c = vec4(min(base.rgb + vec3(1.0, 0.58, 0.2) * glow * 1.15, vec3(1.0)), 1.0);
#elif TRANSITION_TYPE == 29 // film_burn
    float burn = smoothstep(0.0, 1.0, sin(3.14159 * p) * (1.2 - 0.6 * abs(uv.y - 0.5)));
    vec3 flame = mix(vec3(0.95, 0.22, 0.04), vec3(1.0, 0.92, 0.45), pow(burn, 1.6));
    c = vec4(min(mix(p < 0.5 ? a.rgb : b.rgb, flame, burn * 0.92), vec3(1.0)), 1.0);
#elif TRANSITION_TYPE == 30 // film_roll
    float y = fract(uv.y + e);
    float bar = smoothstep(0.03, 0.0, abs(fract(uv.y + e) - 0.02));
    c = (uv.y + e < 1.0 ? texture(uFrom, vec2(uv.x, y)) : texture(uTo, vec2(uv.x, y))) * (1.0 - bar * 0.9);
#elif TRANSITION_TYPE == 31 // rgb_split_cut
    float burst = sin(3.14159 * p);
    float ca = 0.065 * burst;
    vec4 base = p < 0.5 ? a : b;
    c = vec4(
      p < 0.5 ? texture(uFrom, clamp(uv + vec2(ca, 0.0), 0.0, 1.0)).r : texture(uTo, clamp(uv + vec2(ca, 0.0), 0.0, 1.0)).r,
      base.g,
      p < 0.5 ? texture(uFrom, clamp(uv - vec2(ca, 0.0), 0.0, 1.0)).b : texture(uTo, clamp(uv - vec2(ca, 0.0), 0.0, 1.0)).b,
      1.0
    );
#elif TRANSITION_TYPE == 32 // tv_off (CRT collapse)
    if (p < 0.5) {
      float t = p * 2.0;
      float sy = max(0.004, 1.0 - t * t);
      float sx = t > 0.7 ? max(0.005, 1.0 - (t - 0.7) / 0.3) : 1.0;
      vec2 q = (uv - 0.5) / vec2(sx, sy) + 0.5;
      bool inB = q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0;
      c = inB ? mix(texture(uFrom, q), vec4(1.0), t * 0.65) : vec4(0.0, 0.0, 0.0, 1.0);
    } else {
      float t = (1.0 - p) * 2.0;
      float sy = max(0.004, 1.0 - t * t);
      vec2 q = (uv - 0.5) / vec2(1.0, sy) + 0.5;
      c = (q.y >= 0.0 && q.y <= 1.0) ? mix(texture(uTo, q), vec4(1.0), t * 0.5) : vec4(0.0, 0.0, 0.0, 1.0);
    }
#elif TRANSITION_TYPE == 33 // pixel_dissolve
    float sz = 1.0 + sin(3.14159 * p) * 64.0;
    vec2 cell = vec2(sz / (uAspect * 100.0), sz / 100.0);
    vec2 puv = (floor(uv / cell) + 0.5) * cell;
    c = mix(texture(uFrom, clamp(puv, 0.0, 1.0)), texture(uTo, clamp(puv, 0.0, 1.0)), e);
#elif TRANSITION_TYPE == 34 // wipe_right
    c = mix(a, b, smoothstep(-0.02, 0.02, e - uv.x));
#elif TRANSITION_TYPE == 35 // wipe_up
    c = mix(a, b, smoothstep(-0.02, 0.02, uv.y - (1.0 - e)));
#elif TRANSITION_TYPE == 36 // wipe_down
    c = mix(a, b, smoothstep(-0.02, 0.02, e - uv.y));
#elif TRANSITION_TYPE == 37 // diagonal_wipe
    float d = (uv.x + uv.y) * 0.5;
    c = mix(a, b, smoothstep(-0.025, 0.025, e - d));
#elif TRANSITION_TYPE == 38 // clock_wipe
    vec2 q = uv - 0.5;
    float ang = mod(atan(q.x, -q.y), 6.2831853) / 6.2831853;
    c = mix(a, b, smoothstep(-0.01, 0.01, e - ang));
#elif TRANSITION_TYPE == 39 // barn_door
    c = mix(a, b, smoothstep(-0.02, 0.02, e * 0.5 - abs(uv.x - 0.5)));
#elif TRANSITION_TYPE == 40 // iris_close
    float d = length((uv - 0.5) * vec2(uAspect, 1.0));
    float r = (1.0 - e) * length(vec2(uAspect, 1.0)) * 0.5;
    c = mix(a, b, smoothstep(-0.006, 0.006, d - r));
#elif TRANSITION_TYPE == 41 // heart_reveal
    vec2 q = (uv - 0.5) * vec2(uAspect, -1.0) / max(0.001, e * 1.65);
    q.y += 0.25;
    float hs = q.x * q.x + pow(q.y - sqrt(max(0.0, abs(q.x))), 2.0) - 0.6;
    c = mix(b, a, smoothstep(-0.03, 0.03, hs));
#else
  c = mix(a, b, p);
#endif
  outColor = c;
}`;

export const TRANSITION_TYPES: Record<string, number> = {
  dissolve: 0,
  blur_dissolve: 14,
  spin: 13,
  rotate_cw: 24,
  rotate_ccw: 25,
  flip_3d: 26,
  cube_3d: 27,
  glitch: 15,
  rgb_split_cut: 31,
  pixel_dissolve: 33,
  fade_black: 1,
  fade_white: 2,
  flash: 17,
  light_leak_wipe: 28,
  film_burn: 29,
  film_roll: 30,
  tv_off: 32,
  slide_left: 3,
  slide_right: 4,
  slide_up: 5,
  slide_down: 6,
  push_left: 7,
  whip_pan: 16,
  whip_pan_right: 18,
  whip_pan_up: 19,
  whip_pan_down: 20,
  pull_in: 23,
  push_up: 8,
  zoom_in: 9,
  zoom_out: 10,
  zoom_blur_in: 21,
  zoom_blur_out: 22,
  wipe_left: 11,
  wipe_right: 34,
  wipe_up: 35,
  wipe_down: 36,
  diagonal_wipe: 37,
  clock_wipe: 38,
  barn_door: 39,
  circle_reveal: 12,
  iris_close: 40,
  heart_reveal: 41,
};

/** Transition ids drawn with their own shader (others fall back to a dissolve). */
export const NATIVE_TRANSITIONS = Object.keys(TRANSITION_TYPES);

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

/** Effect ids drawn by effectShader (blur and glow also use the separable blur pass). */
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
  flash: 14,
  vhs: 15,
  glitch: 16,
  halftone: 17,
  kaleidoscope: 18,
  fisheye: 19,
  shake: 20,
  zoom_pulse: 21,
  denoise: 22,
  chroma_key: 23,
  halation: 24,
  anamorphic_flare: 25,
  starburst: 26,
  super_8: 27,
  crt: 28,
  thermal: 29,
  night_vision: 30,
  negative: 31,
  comic: 32,
  neon_edges: 33,
  wave: 34,
  swirl: 35,
  grid_mirror: 36,
  handheld: 37,
  tv_static: 38,
  rgb_echo: 39,
  spin_blur: 40,
  sunbeams: 41,
  duotone: 42,
  bloom_mist: 43,
  color_vignette: 44,
  skin_smooth: 45,
  datamosh: 46,
};

/** The second glow pass (adds the blurred highlights back). */
export const GLOW_ADD = 12;

/** Effects the compositor can draw today (blur is separable, the rest single-pass). */
export const SUPPORTED_EFFECTS = ["blur", ...Object.keys(EFFECT_TYPES)];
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
