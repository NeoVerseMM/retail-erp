/**
 * Duwun Star Retail ERP — Liquid Glass v3.5 Shared WebGL2 Optical Lens Engine.
 *
 * Single offscreen WebGL2 context blitting into each surface's lightweight 2D `<canvas>`
 * so any number of glass controls never hit browser WebGL context limits and consume
 * `0%` GPU at rest (frame rendering runs strictly on mount, resize, interaction, or theme switch).
 *
 * Supports:
 * - Optical button / pill lenses (`primary`, `destructive`, `success`, `floating`, `floatingGlass`, `clear`, `lens`)
 * - Frosted popup / menu / overlay glass (`frosted`)
 * - Radial edge-pull frosted card glass (`card` — 3.2px frost, 1.5x saturation, static under pointer)
 *
 * Automatically yields to opaque / CSS fallback whenever WebGL2 is unavailable or under
 * `prefers-reduced-transparency`, `prefers-contrast: more`, `forced-colors: active`, or print.
 */

export type GlassMaterialKind =
  | "clear"
  | "primary"
  | "destructive"
  | "success"
  | "floating"
  | "floatingGlass"
  | "frosted"
  | "lens"
  | "card";

export type RgbaTuple = readonly [number, number, number, number];

export interface GlassDrawSpec {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly bevel?: number;
  readonly refract?: number;
  readonly frost?: number;
  readonly kind: GlassMaterialKind;
  readonly isDark: boolean;
  readonly disabled?: boolean;
  readonly mouseX: number;
  readonly mouseY: number;
  readonly hover: number;
  readonly press: number;
}

const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uBack;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uDark;
uniform vec4 uRect;   // cx, cy, hx, hy (CSS px)
uniform vec4 uParam;  // radius, bevel, refract, frostPx
uniform vec4 uTint;   // r, g, b, tintAlpha
uniform vec4 uState;  // pressGlow, hoverAmt, cardMode, 0.0

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float shapeDist(vec2 p) {
  vec2 lp = p - uRect.xy;
  float r = min(uParam.x, min(uRect.z, uRect.w));
  return sdRoundBox(lp, uRect.zw, r);
}

vec3 sampleBackdrop(vec2 px, float frostPx) {
  vec2 uv = clamp(px / max(uRes, vec2(1.0)), vec2(0.001), vec2(0.999));
  uv.y = 1.0 - uv.y;
  if (frostPx <= 0.4) {
    return texture(uBack, uv).rgb;
  }
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  float sigma = frostPx * 0.55;
  for (int i = 0; i < 16; i++) {
    float fi = float(i) + 0.5;
    float rad = sqrt(fi / 16.0) * frostPx;
    float ang = fi * 2.39996323;
    vec2 off = vec2(cos(ang), sin(ang)) * rad;
    vec2 suv = clamp((px + off) / max(uRes, vec2(1.0)), vec2(0.001), vec2(0.999));
    suv.y = 1.0 - suv.y;
    float w = exp(-0.5 * (rad * rad) / max(sigma * sigma, 1.0));
    acc += texture(uBack, suv).rgb * w;
    wSum += w;
  }
  return acc / max(wSum, 0.0001);
}

void main() {
  vec2 px = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
  float d = shapeDist(px);
  float mask = smoothstep(0.9, -0.9, d);
  if (mask <= 0.001) {
    outColor = vec4(0.0);
    return;
  }

  // Dedicated GlassCard optical path: unbroken 4-corner inset SDF + radial rim pull + silky frost + continuous 360-deg Fresnel rim
  if (uState.z > 0.5) {
    vec2 cardHalf = max(uRect.zw - vec2(0.75), vec2(1.0));
    float cardR = min(max(uParam.x - 0.75, 0.0), min(cardHalf.x, cardHalf.y));
    float cd = sdRoundBox(px - uRect.xy, cardHalf, cardR);
    float cMask = smoothstep(0.85, -0.85, cd);
    if (cMask <= 0.001) {
      outColor = vec4(0.0);
      return;
    }

    float cEps = 1.0;
    vec2 cGrad = normalize(vec2(
      sdRoundBox(px + vec2(cEps, 0.0) - uRect.xy, cardHalf, cardR) - sdRoundBox(px - vec2(cEps, 0.0) - uRect.xy, cardHalf, cardR),
      sdRoundBox(px + vec2(0.0, cEps) - uRect.xy, cardHalf, cardR) - sdRoundBox(px - vec2(0.0, cEps) - uRect.xy, cardHalf, cardR)
    ) + vec2(1e-5));

    float minHalf = min(cardHalf.x, cardHalf.y);
    float inside = clamp(-cd / max(0.68 * minHalf, 1.0), 0.0, 1.0);
    float edgePull = pow(1.0 - inside, 10.0);
    vec2 pullVec = normalize(uRect.xy - px + vec2(1e-4)) * edgePull * min(uRes.x, uRes.y) * 0.12;

    vec3 col = sampleBackdrop(px + pullVec, max(uParam.w, 4.2));
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, 1.45);

    col = mix(col, uTint.rgb, uTint.a * (1.0 - edgePull * 0.18));

    // Gentle top dome frosted sheen
    float topDome = clamp(1.0 - (px.y / max(uRes.y * 0.72, 1.0)), 0.0, 1.0);
    col += vec3(1.0) * pow(topDome, 2.4) * (uDark > 0.5 ? 0.048 : 0.12);

    // Continuous 360-degree diamond hairline around all 4 rounded corners
    vec2 cardLight = normalize(vec2(-0.42, -0.91));
    float specTop = pow(max(0.0, dot(cGrad, cardLight)), 1.7);
    float specBounce = pow(max(0.0, dot(cGrad, -cardLight)), 2.4);
    float rimLine = smoothstep(1.15, 0.0, abs(cd + 0.65));
    float innerSheen = pow(clamp(1.0 - (-cd) / 14.0, 0.0, 1.0), 3.6);

    if (uDark > 0.5) {
      float rimAlpha = 0.15 + 0.34 * specTop + 0.09 * specBounce;
      col += vec3(0.95, 0.97, 1.0) * (rimLine * rimAlpha + innerSheen * 0.055 * (0.25 + 0.75 * specTop));
    } else {
      col = mix(col, vec3(0.68, 0.73, 0.84), rimLine * 0.34);
      col += vec3(1.0) * (rimLine * (0.28 + 0.52 * specTop) + innerSheen * 0.08 * specTop);
    }

    outColor = vec4(col, cMask);
    return;
  }

  float bevel = uParam.y;
  float refractAmt = uParam.z;
  float frostPx = uParam.w;
  float pressGlow = uState.x;
  float hoverAmt = uState.y;

  // Crystal Clear Glass optical path (uTint.a <= 0.001): truly transparent body + pure specular rim
  if (uTint.a <= 0.001) {
    vec2 clearHalf = max(uRect.zw - vec2(0.55), vec2(1.0));
    float clearR = min(max(uParam.x - 0.55, 0.0), min(clearHalf.x, clearHalf.y));
    float cd = sdRoundBox(px - uRect.xy, clearHalf, clearR);
    float cMask = smoothstep(0.85, -0.85, cd);
    if (cMask <= 0.001) {
      outColor = vec4(0.0);
      return;
    }

    float cEps = 1.0;
    vec2 cGrad = normalize(vec2(
      sdRoundBox(px + vec2(cEps, 0.0) - uRect.xy, clearHalf, clearR) - sdRoundBox(px - vec2(cEps, 0.0) - uRect.xy, clearHalf, clearR),
      sdRoundBox(px + vec2(0.0, cEps) - uRect.xy, clearHalf, clearR) - sdRoundBox(px - vec2(0.0, cEps) - uRect.xy, clearHalf, clearR)
    ) + vec2(1e-5));

    float cEdge = clamp(1.0 - (-cd) / max(bevel, 1.0), 0.0, 1.0);
    float topDome = clamp(1.0 - (px.y / max(uRes.y * 0.75, 1.0)), 0.0, 1.0);

    vec2 lightDir = normalize(vec2(-0.52, -0.85));
    vec2 toMouse = uMouse - px;
    float mouseDist = length(toMouse);
    vec2 mouseDir = toMouse / max(mouseDist, 1.0);
    float mouseInf = exp(-mouseDist / 140.0) * (0.4 + hoverAmt * 0.5);
    vec2 actLight = normalize(mix(lightDir, mouseDir, mouseInf * 0.6));

    float rimBand = smoothstep(1.25, 0.0, abs(cd + 0.75));
    float edgeStroke = smoothstep(1.0, 0.0, abs(cd));
    float specTop = pow(max(0.0, dot(cGrad, actLight)), 2.0);
    float specBounce = pow(max(0.0, dot(cGrad, -actLight)), 2.8);
    float innerSheen = pow(cEdge, 4.2);
    float cursorGlow = exp(-mouseDist / 85.0) * (0.04 + pressGlow * 0.14 + hoverAmt * 0.06);

    if (uDark > 0.5) {
      // Pure spotless crystal glass on dark surfaces: transparent middle + luminous white Fresnel rim
      float bodyAlpha = 0.04 + hoverAmt * 0.035 + pow(topDome, 2.2) * 0.045;
      float rimAlpha = rimBand * (0.16 + 0.44 * specTop + 0.14 * specBounce) + edgeStroke * 0.1 + innerSheen * 0.07 * (0.3 + 0.7 * specTop);
      float totalAlpha = clamp(bodyAlpha + rimAlpha + cursorGlow, 0.0, 0.92);
      outColor = vec4(vec3(0.97, 0.98, 1.0), cMask * totalAlpha);
    } else {
      // Pure spotless crystal glass on light surfaces: Porter-Duff over-composited clear body, hairline edge, and white specular rim
      vec4 body = vec4(vec3(0.96, 0.98, 1.0), clamp(0.02 + hoverAmt * 0.045 + pow(topDome, 2.2) * 0.035, 0.0, 0.3));
      vec4 innerShade = vec4(vec3(0.74, 0.78, 0.86), innerSheen * (0.06 + 0.08 * specBounce));
      vec4 stroke = vec4(vec3(0.56, 0.61, 0.71), edgeStroke * clamp(0.36 + 0.14 * specBounce - 0.1 * specTop, 0.18, 0.52));
      vec4 spec = vec4(vec3(1.0), clamp(rimBand * (0.18 + 0.54 * specTop) + cursorGlow, 0.0, 0.85));

      vec3 premul = body.rgb * body.a;
      float a = body.a;
      premul = innerShade.rgb * innerShade.a + premul * (1.0 - innerShade.a);
      a = innerShade.a + a * (1.0 - innerShade.a);
      premul = stroke.rgb * stroke.a + premul * (1.0 - stroke.a);
      a = stroke.a + a * (1.0 - stroke.a);
      premul = spec.rgb * spec.a + premul * (1.0 - spec.a);
      a = spec.a + a * (1.0 - spec.a);

      vec3 finalRgb = a > 0.0001 ? premul / a : vec3(1.0);
      outColor = vec4(finalRgb, cMask * a);
    }
    return;
  }

  float eps = 1.2;
  float dx = shapeDist(px + vec2(eps, 0.0)) - shapeDist(px - vec2(eps, 0.0));
  float dy = shapeDist(px + vec2(0.0, eps)) - shapeDist(px - vec2(0.0, eps));
  vec2 grad = normalize(vec2(dx, dy) + vec2(1e-5));

  float edgeBand = clamp(1.0 - (-d) / max(bevel, 1.0), 0.0, 1.0);
  float slope = pow(edgeBand, 1.8);

  vec2 bend = -grad * slope * refractAmt;
  vec2 fromCenter = (px - uRect.xy) / max(min(uRect.z, uRect.w), 1.0);
  vec2 mag = -fromCenter * (1.0 - slope) * (refractAmt * 0.12);
  vec2 dispVec = grad * slope * (uDark > 0.5 ? 1.55 : 1.15);

  vec3 col;
  if (frostPx <= 0.4) {
    col = vec3(
      sampleBackdrop(px + bend + mag + dispVec, 0.0).r,
      sampleBackdrop(px + bend + mag, 0.0).g,
      sampleBackdrop(px + bend + mag - dispVec, 0.0).b
    );
  } else {
    vec3 baseFrost = sampleBackdrop(px + bend + mag, frostPx);
    float rCh = sampleBackdrop(px + bend + dispVec, frostPx * 0.45).r;
    float bCh = sampleBackdrop(px + bend - dispVec, frostPx * 0.45).b;
    col = mix(baseFrost, vec3(rCh, baseFrost.g, bCh), slope * 0.4);
  }

  // Gentle optical vibrancy lift
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, uDark > 0.5 ? 1.2 : 1.14);

  // Jewel-bright tinted glass
  float bodyMix = mix(uTint.a, uTint.a * 0.9, slope * 0.42);
  col = mix(col, uTint.rgb, bodyMix);
  float topDome = clamp(0.5 - (px.y - uRect.y) / max(uRect.w * 2.0, 1.0), 0.0, 1.0);
  col += mix(uTint.rgb * 0.45, vec3(1.0), 0.65) * pow(topDome, 2.4) * (0.08 + hoverAmt * 0.05);

  // Razor-thin 1.3px diamond Fresnel specular rim + cursor catchlight
  vec2 lightDir = normalize(vec2(-0.55, -0.84));
  vec2 toMouse = uMouse - px;
  float mouseDist = length(toMouse);
  vec2 mouseDir = toMouse / max(mouseDist, 1.0);
  float mouseInfluence = exp(-mouseDist / 150.0) * (0.45 + hoverAmt * 0.45);
  vec2 activeLight = normalize(mix(lightDir, mouseDir, mouseInfluence * 0.6));

  float rimBand = smoothstep(1.3, 0.0, abs(d + 0.55));
  float outerHighlight = pow(edgeBand, 4.6);
  float specTop = pow(max(0.0, dot(grad, activeLight)), 2.2);
  float specBounce = pow(max(0.0, dot(grad, -activeLight)), 3.2);

  float isTinted = step(0.5, uTint.a);
  vec3 rimColor = mix(vec3(1.0), mix(uTint.rgb * 1.25, vec3(1.0), 0.72), isTinted);
  float rimStrength = (uDark > 0.5 ? 0.44 : 0.74) * (0.28 + 0.72 * specTop) * rimBand;
  float bounceStrength = (uDark > 0.5 ? 0.14 : 0.26) * specBounce * rimBand;
  float innerCaustic = (uDark > 0.5 ? 0.06 : 0.1) * outerHighlight * (0.35 + 0.65 * specTop);
  col += rimColor * (rimStrength + bounceStrength + innerCaustic);

  // Subtle 0.95px outer hairline
  float edgeStroke = smoothstep(0.95, 0.0, abs(d));
  if (uDark < 0.5 && uTint.a < 0.5) {
    col = mix(col, vec3(0.68, 0.72, 0.82), edgeStroke * 0.34);
  } else {
    col += vec3(1.0) * edgeStroke * (uDark > 0.5 ? 0.11 : 0.2);
  }

  // Subtle cursor / press radial highlight
  float cursorGlow = exp(-mouseDist / 85.0) * (0.04 + pressGlow * 0.15 + hoverAmt * 0.05);
  col += vec3(1.0) * cursorGlow;

  outColor = vec4(col, mask);
}`;

/** Resolves vivid v3.4 optical RGBA tint for each Duwun Star material kind. */
export function resolveGlassTint(
  kind: GlassMaterialKind,
  isDark: boolean,
  disabled = false,
): RgbaTuple {
  let base: RgbaTuple;
  switch (kind) {
    case "primary":
      base = isDark ? [0.22, 0.34, 1.0, 0.94] : [0.18, 0.28, 0.9, 0.95];
      break;
    case "destructive":
      base = isDark ? [1.0, 0.24, 0.19, 0.94] : [0.89, 0.05, 0.09, 0.95];
      break;
    case "success":
      base = isDark ? [0.16, 0.84, 0.34, 0.93] : [0.09, 0.58, 0.25, 0.94];
      break;
    case "floating":
      base = isDark ? [0.16, 0.16, 0.2, 0.88] : [1.0, 1.0, 1.0, 0.94];
      break;
    case "floatingGlass":
      base = [0.14, 0.16, 0.22, 0.52];
      break;
    case "frosted":
      base = isDark ? [0.1, 0.1, 0.13, 0.62] : [0.99, 0.99, 1.0, 0.72];
      break;
    case "card":
      // bilalgursen/liquid-glass GlassCard tint: 85% white on light, 62% dark neutral graphite on dark
      base = isDark ? [0.155, 0.165, 0.2, 0.62] : [1.0, 1.0, 1.0, 0.85];
      break;
    case "lens":
      base = isDark ? [0.18, 0.19, 0.24, 0.32] : [1.0, 1.0, 1.0, 0.48];
      break;
    case "clear":
    default:
      base = [0, 0, 0, 0];
      break;
  }

  if (!disabled) {
    return base;
  }
  return [base[0] * 0.6, base[1] * 0.6, base[2] * 0.68, Math.min(base[3], 0.55)];
}

/** Resolves default bevel, refraction strength, and frost blur (CSS px) per material kind. */
export function resolveGlassOptics(kind: GlassMaterialKind): {
  readonly bevel: number;
  readonly refract: number;
  readonly frost: number;
} {
  switch (kind) {
    case "card":
      return { bevel: 16, refract: 12, frost: 4.5 };
    case "frosted":
      return { bevel: 15, refract: 14, frost: 8.5 };
    case "floatingGlass":
      return { bevel: 14, refract: 14, frost: 7 };
    case "clear":
    case "lens":
      return { bevel: 14, refract: 14, frost: 0 };
    case "floating":
      return { bevel: 14, refract: 11, frost: 4 };
    case "primary":
    case "destructive":
    case "success":
    default:
      return { bevel: 14, refract: 10, frost: 0 };
  }
}

/**
 * Checks whether `prefers-reduced-motion: reduce` is active.
 * Accepts an optional `matchMedia` implementation for pure deterministic testing.
 */
export function prefersReducedMotion(
  matchMediaFn?: ((query: string) => { readonly matches: boolean }) | null,
): boolean {
  const matcher =
    matchMediaFn !== undefined
      ? matchMediaFn
      : typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : null;
  if (!matcher) {
    return false;
  }
  return Boolean(matcher("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Resolves whether a `GlassSurface` should attach interactive pointer catchlight/tilt
 * listeners. Always returns `false` for static `card` surfaces, explicitly non-interactive
 * surfaces, or when `prefers-reduced-motion: reduce` is active (static glass frames still paint).
 */
export function shouldEnableGlassPointerMotion(
  kind: GlassMaterialKind,
  interactive?: boolean,
  reducedMotion?: boolean,
): boolean {
  const requested = interactive ?? kind !== "card";
  if (!requested) {
    return false;
  }
  return !(reducedMotion ?? prefersReducedMotion());
}

/**
 * Checks whether optical WebGL2 rendering should be bypassed for accessibility, print,
 * or explicit Explorer fallback preview mode.
 */
export function shouldBypassLiquidGlass(host?: HTMLElement | null): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return true;
  }
  if (host?.closest("[data-mist-fallback]")) {
    return true;
  }
  if (typeof window.matchMedia === "function") {
    if (
      window.matchMedia("(prefers-reduced-transparency: reduce)").matches ||
      window.matchMedia("(prefers-contrast: more)").matches ||
      window.matchMedia("(forced-colors: active)").matches ||
      window.matchMedia("print").matches
    ) {
      return true;
    }
  }
  return false;
}

interface SharedEngineInstance {
  readonly renderInto: (
    target2dCanvas: HTMLCanvasElement,
    backdropCanvas: HTMLCanvasElement,
    spec: GlassDrawSpec,
  ) => boolean;
}

let cachedEngine: SharedEngineInstance | null | undefined;

function createSharedEngine(): SharedEngineInstance | null {
  if (typeof document === "undefined") {
    return null;
  }
  const glCanvas = document.createElement("canvas");
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = glCanvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }
  if (!gl) {
    return null;
  }

  const compile = (type: number, src: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const loc = {
    uBack: gl.getUniformLocation(prog, "uBack"),
    uRes: gl.getUniformLocation(prog, "uRes"),
    uMouse: gl.getUniformLocation(prog, "uMouse"),
    uDark: gl.getUniformLocation(prog, "uDark"),
    uRect: gl.getUniformLocation(prog, "uRect"),
    uParam: gl.getUniformLocation(prog, "uParam"),
    uTint: gl.getUniformLocation(prog, "uTint"),
    uState: gl.getUniformLocation(prog, "uState"),
  };

  glCanvas.addEventListener("webglcontextlost", () => {
    cachedEngine = undefined;
  });

  return {
    renderInto(target2dCanvas, backdropCanvas, spec) {
      if (gl.isContextLost()) {
        cachedEngine = undefined;
        return false;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, spec.width);
      const cssH = Math.max(1, spec.height);
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));

      if (target2dCanvas.width !== pxW || target2dCanvas.height !== pxH) {
        target2dCanvas.width = pxW;
        target2dCanvas.height = pxH;
      }
      const outCtx = target2dCanvas.getContext("2d");
      if (!outCtx) {
        return false;
      }

      if (glCanvas.width !== pxW || glCanvas.height !== pxH) {
        glCanvas.width = pxW;
        glCanvas.height = pxH;
      }

      const optics = resolveGlassOptics(spec.kind);
      const tint = resolveGlassTint(spec.kind, spec.isDark, spec.disabled);
      const isCard = spec.kind === "card";

      gl.viewport(0, 0, pxW, pxH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backdropCanvas);

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc.uBack, 0);
      gl.uniform2f(loc.uRes, cssW, cssH);
      gl.uniform2f(loc.uMouse, spec.mouseX, spec.mouseY);
      gl.uniform1f(loc.uDark, spec.isDark ? 1.0 : 0.0);
      gl.uniform4f(loc.uRect, cssW / 2, cssH / 2, cssW / 2, cssH / 2);
      gl.uniform4f(
        loc.uParam,
        spec.radius,
        spec.bevel ?? optics.bevel,
        spec.refract ?? optics.refract,
        spec.frost ?? optics.frost,
      );
      gl.uniform4f(loc.uTint, tint[0], tint[1], tint[2], tint[3]);
      gl.uniform4f(
        loc.uState,
        isCard ? 0 : spec.press,
        isCard ? 0 : spec.hover,
        isCard ? 1.0 : 0.0,
        0.0,
      );

      // Write straight RGBA directly from the fullscreen quad (context uses premultipliedAlpha: false)
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      outCtx.clearRect(0, 0, pxW, pxH);
      outCtx.drawImage(glCanvas, 0, 0, pxW, pxH);
      return true;
    },
  };
}

/** Returns the process-wide shared WebGL2 Liquid Glass renderer, or `null` if unavailable. */
export function getSharedLiquidGlassEngine(): SharedEngineInstance | null {
  if (cachedEngine === undefined) {
    cachedEngine = createSharedEngine();
  }
  return cachedEngine;
}
