/**
 * Lightweight, zero-CORS-taint Canvas2D backdrop synthesizer for Liquid Glass v3.4.
 *
 * Samples the nearest opaque ancestor background and theme polarity around a glass host
 * so the WebGL2 SDF bevel produces authentic edge refraction and chromatic catchlights
 * without blocking frames or hitting cross-origin canvas taint restrictions.
 */

export function resolveEffectiveDarkMode(host?: HTMLElement | null): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const scoped = host?.closest<HTMLElement>("[data-theme-preview]");
  if (scoped) {
    return scoped.getAttribute("data-theme-preview") === "dark";
  }
  const root = document.documentElement;
  if (root.classList.contains("dark")) {
    return true;
  }
  const themeAttr = root.getAttribute("data-theme");
  if (themeAttr === "LIGHT") {
    return false;
  }
  if (themeAttr === "DARK") {
    return true;
  }
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function findNearestOpaqueBackground(host: HTMLElement | null, isDark: boolean): string {
  const fallback = isDark ? "#121216" : "#F6F8FC";
  if (!host || typeof window === "undefined") {
    return fallback;
  }
  let el: HTMLElement | null = host.parentElement;
  let hops = 0;
  while (el && hops < 8) {
    const bg = window.getComputedStyle(el).backgroundColor;
    if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)" && !/\/\s*0\)$/.test(bg)) {
      return bg;
    }
    el = el.parentElement;
    hops += 1;
  }
  return fallback;
}

/**
 * Paints a fast optical backdrop texture into `backdropCanvas` sized for `width × height`
 * CSS px. Incorporating subtle scroll phase shifts ensures floating utility bars and POS
 * capsules visibly refract motion as content scrolls underneath.
 */
export function paintGlassBackdrop(
  backdropCanvas: HTMLCanvasElement,
  host: HTMLElement | null,
  width: number,
  height: number,
  isDark: boolean,
  scrollOffset = 0,
  isCard = false,
): void {
  const cssW = Math.max(1, Math.round(width));
  const cssH = Math.max(1, Math.round(height));
  // Backdrop texture can run at 1x CSS resolution for instant uploads & crisp bevel interpolation.
  if (backdropCanvas.width !== cssW || backdropCanvas.height !== cssH) {
    backdropCanvas.width = cssW;
    backdropCanvas.height = cssH;
  }
  const ctx = backdropCanvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const baseBg = findNearestOpaqueBackground(host, isDark);
  ctx.fillStyle = baseBg;
  ctx.fillRect(0, 0, cssW, cssH);

  // For GlassCard inside a stage container, map the card's true spatial position across the stage bloom
  if (isCard && host) {
    const stage =
      host.closest<HTMLElement>(".erp-mist-stage-backdrop, .erp-mist-canvas") ?? host.parentElement;
    const hostRect = host.getBoundingClientRect();
    const stageRect = stage?.getBoundingClientRect();
    const sw = stageRect && stageRect.width > 10 ? stageRect.width : cssW;
    const sh = stageRect && stageRect.height > 10 ? stageRect.height : cssH;
    const ox = stageRect ? hostRect.left - stageRect.left : 0;
    const oy = stageRect ? hostRect.top - stageRect.top : 0;

    const blooms: ReadonlyArray<readonly [number, number, number, string]> = isDark
      ? [
          [sw * 0.16 - ox, sh * 0.45 - oy, Math.max(sw * 0.45, 220), "rgba(138, 180, 255, 0.24)"],
          [sw * 0.56 - ox, sh * 0.22 - oy, Math.max(sw * 0.48, 240), "rgba(53, 82, 250, 0.34)"],
          [sw * 0.86 - ox, sh * 0.82 - oy, Math.max(sw * 0.45, 220), "rgba(60, 194, 204, 0.28)"],
        ]
      : [
          [sw * 0.16 - ox, sh * 0.45 - oy, Math.max(sw * 0.45, 220), "rgba(138, 180, 255, 0.22)"],
          [sw * 0.56 - ox, sh * 0.22 - oy, Math.max(sw * 0.48, 240), "rgba(45, 67, 214, 0.24)"],
          [sw * 0.86 - ox, sh * 0.82 - oy, Math.max(sw * 0.45, 220), "rgba(42, 151, 166, 0.22)"],
        ];

    for (const [bx, by, radius, color] of blooms) {
      const grad = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
      grad.addColorStop(0, color);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cssW, cssH);
    }
    return;
  }

  // Subtle ambient Duwun Star Royal Indigo + Ocean Teal environmental reflections
  const shiftY = ((scrollOffset * 0.35) % Math.max(cssH, 48)) - cssH * 0.2;
  const g1 = ctx.createRadialGradient(
    cssW * 0.18,
    cssH * 0.25 + shiftY,
    2,
    cssW * 0.18,
    cssH * 0.25 + shiftY,
    Math.max(cssW, cssH) * 0.72,
  );
  g1.addColorStop(0, isDark ? "rgba(53, 82, 250, 0.24)" : "rgba(45, 67, 214, 0.13)");
  g1.addColorStop(1, "rgba(45, 67, 214, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, cssW, cssH);

  const g2 = ctx.createRadialGradient(
    cssW * 0.85,
    cssH * 0.82 - shiftY * 0.5,
    2,
    cssW * 0.85,
    cssH * 0.82 - shiftY * 0.5,
    Math.max(cssW, cssH) * 0.65,
  );
  g2.addColorStop(0, isDark ? "rgba(60, 194, 204, 0.18)" : "rgba(42, 151, 166, 0.12)");
  g2.addColorStop(1, "rgba(42, 151, 166, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, cssW, cssH);

  // Crisp sub-grid lines so rim refraction bends fine optical detail at the curved bevel
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.055)" : "rgba(13, 27, 49, 0.055)";
  ctx.lineWidth = 1;
  const step = 22;
  const phaseY = ((scrollOffset % step) + step) % step;
  for (let x = 0.5; x < cssW; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, cssH);
    ctx.stroke();
  }
  for (let y = phaseY + 0.5; y < cssH; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(cssW, y);
    ctx.stroke();
  }
}
