"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { paintGlassBackdrop, resolveEffectiveDarkMode } from "./dom-backdrop";
import {
  getSharedLiquidGlassEngine,
  prefersReducedMotion,
  shouldBypassLiquidGlass,
  shouldEnableGlassPointerMotion,
  type GlassMaterialKind,
} from "./liquid-glass-engine";

export interface GlassSurfaceProps {
  readonly kind: GlassMaterialKind;
  /** Corner radius in CSS px (`9999` for pill capsules). */
  readonly radius?: number;
  readonly disabled?: boolean;
  /** Listen to window scroll to shift backdrop refraction on sticky bars / floating pills. */
  readonly trackScroll?: boolean;
  /** Disable pointer catchlight listeners (automatically `false` for static `card` surfaces). */
  readonly interactive?: boolean;
  readonly className?: string;
}

/**
 * Mounts a zero-dependency WebGL2 optical glass lens layer (`<canvas>`) inside any
 * `relative` host element. Sleeps at `0%` GPU at rest and automatically yields to
 * crisp CSS Liquid Mist / Opaque AA fallbacks under Reduced Transparency, High Contrast,
 * Forced Colors, Print, SSR, or missing WebGL2.
 */
export function GlassSurface({
  kind,
  radius = 9999,
  disabled = false,
  trackScroll = false,
  interactive,
  className,
}: GlassSurfaceProps) {
  const isInteractive = interactive ?? kind !== "card";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const specRef = useRef({ kind, radius, disabled, trackScroll });
  const scheduleDrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    specRef.current = { kind, radius, disabled, trackScroll };
    scheduleDrawRef.current?.();
  }, [disabled, kind, radius, trackScroll]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement ?? null;
    if (!canvas || !host) {
      return;
    }

    const backdropCanvas = document.createElement("canvas");
    let visible = true;
    let rafId = 0;
    let hover = 0;
    let press = 0;
    let mouseX = -400;
    let mouseY = -400;

    const clearCanvas = () => {
      host.removeAttribute("data-lg-active");
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    const drawNow = () => {
      rafId = 0;
      if (!visible || shouldBypassLiquidGlass(host)) {
        clearCanvas();
        return;
      }

      const engine = getSharedLiquidGlassEngine();
      if (!engine) {
        clearCanvas();
        return;
      }

      const canvasRect = canvas.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      const width = canvasRect.width >= 2 ? canvasRect.width : hostRect.width;
      const height = canvasRect.height >= 2 ? canvasRect.height : hostRect.height;
      if (width < 2 || height < 2) {
        return;
      }

      const current = specRef.current;
      const isDark = resolveEffectiveDarkMode(host);
      const scrollY = current.trackScroll ? window.scrollY || 0 : 0;
      paintGlassBackdrop(
        backdropCanvas,
        host,
        width,
        height,
        isDark,
        scrollY,
        current.kind === "card",
      );

      const rendered = engine.renderInto(canvas, backdropCanvas, {
        width,
        height,
        radius: current.radius,
        kind: current.kind,
        isDark,
        disabled: current.disabled,
        mouseX,
        mouseY,
        hover,
        press,
      });

      if (rendered) {
        host.setAttribute("data-lg-active", "true");
      } else {
        clearCanvas();
      }
    };

    const scheduleDraw = () => {
      if (rafId !== 0) {
        return;
      }
      rafId = window.requestAnimationFrame(drawNow);
    };
    scheduleDrawRef.current = scheduleDraw;

    let pointerListenersAttached = false;

    const resetPointerState = () => {
      hover = 0;
      press = 0;
      mouseX = -400;
      mouseY = -400;
    };

    const handlePointerEnter = () => {
      hover = 1;
      scheduleDraw();
    };
    const handlePointerLeave = () => {
      resetPointerState();
      scheduleDraw();
    };
    const handlePointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      mouseX = event.clientX - rect.left;
      mouseY = event.clientY - rect.top;
      scheduleDraw();
    };
    const handlePointerDown = () => {
      press = 1;
      scheduleDraw();
    };
    const handlePointerUp = () => {
      press = 0;
      scheduleDraw();
    };

    const attachPointerListeners = () => {
      if (pointerListenersAttached) {
        return;
      }
      pointerListenersAttached = true;
      host.addEventListener("pointerenter", handlePointerEnter);
      host.addEventListener("pointerleave", handlePointerLeave);
      host.addEventListener("pointermove", handlePointerMove, { passive: true });
      host.addEventListener("pointerdown", handlePointerDown);
      host.addEventListener("pointerup", handlePointerUp);
      host.addEventListener("pointercancel", handlePointerUp);
    };

    const detachPointerListeners = () => {
      if (!pointerListenersAttached) {
        return;
      }
      pointerListenersAttached = false;
      host.removeEventListener("pointerenter", handlePointerEnter);
      host.removeEventListener("pointerleave", handlePointerLeave);
      host.removeEventListener("pointermove", handlePointerMove);
      host.removeEventListener("pointerdown", handlePointerDown);
      host.removeEventListener("pointerup", handlePointerUp);
      host.removeEventListener("pointercancel", handlePointerUp);
    };

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const syncPointerMotion = (reduced: boolean) => {
      if (shouldEnableGlassPointerMotion(specRef.current.kind, isInteractive, reduced)) {
        attachPointerListeners();
      } else {
        detachPointerListeners();
        resetPointerState();
      }
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      syncPointerMotion(event.matches);
      scheduleDraw();
    };

    syncPointerMotion(motionQuery ? motionQuery.matches : prefersReducedMotion());

    if (motionQuery) {
      if (typeof motionQuery.addEventListener === "function") {
        motionQuery.addEventListener("change", handleMotionChange);
      } else if (typeof motionQuery.addListener === "function") {
        motionQuery.addListener(handleMotionChange);
      }
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(scheduleDraw);
      resizeObserver.observe(host);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        visible = entry.isIntersecting;
        if (visible) {
          scheduleDraw();
        }
      });
      intersectionObserver.observe(host);
    }

    // Repaint when root theme class / data-theme or Explorer preview data attributes change
    const mutationObserver = new MutationObserver(scheduleDraw);
    mutationObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    const scopedThemeAncestor = host.closest<HTMLElement>(
      "[data-theme-preview], [data-mist-fallback]",
    );
    if (scopedThemeAncestor) {
      mutationObserver.observe(scopedThemeAncestor, {
        attributes: true,
        attributeFilter: ["data-theme-preview", "data-mist-fallback"],
      });
    }

    if (trackScroll) {
      window.addEventListener("scroll", scheduleDraw, { passive: true });
    }

    scheduleDraw();

    return () => {
      scheduleDrawRef.current = null;
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      host.removeAttribute("data-lg-active");
      detachPointerListeners();
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === "function") {
          motionQuery.removeEventListener("change", handleMotionChange);
        } else if (typeof motionQuery.removeListener === "function") {
          motionQuery.removeListener(handleMotionChange);
        }
      }
      if (trackScroll) {
        window.removeEventListener("scroll", scheduleDraw);
      }
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      mutationObserver.disconnect();
    };
  }, [isInteractive, trackScroll]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn(
        "erp-lg-canvas pointer-events-none absolute inset-0 -z-10 h-full w-full rounded-[inherit]",
        className,
      )}
    />
  );
}
