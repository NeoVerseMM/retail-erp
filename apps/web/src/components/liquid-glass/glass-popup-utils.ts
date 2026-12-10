"use client";

import { useEffect, useRef, type RefObject } from "react";

export type GlassPopupSide = "bottom" | "top" | "left" | "right";
export type GlassPopupAlign = "start" | "center" | "end";
export type GlassPopupTempo = "quick" | "default";

/** Detects touch-primary / coarse-pointer devices (iOS/Android) to avoid synthetic focus jumps. */
export function isCoarsePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/** True when a button `click` was triggered via keyboard (`Enter`/`Space`) rather than mouse/touch. */
export function isKeyboardClick(event: { readonly detail: number }): boolean {
  return event.detail === 0;
}

export interface PopupPosition {
  readonly top: number;
  readonly left: number;
  readonly minWidth: number;
  readonly resolvedSide: GlassPopupSide;
  readonly anchorWidth: number;
  readonly anchorLeft: number;
  readonly anchorTop: number;
  readonly anchorBottom: number;
}

/**
 * Computes fixed viewport coordinates for a Liquid Glass popup with automatic
 * viewport clamping (`8px` margin) and vertical/horizontal edge flipping so menus
 * never clip off-screen on 360px phones or desktop viewports.
 */
export function computePopupPosition(
  anchorEl: HTMLElement,
  menuWidth: number,
  menuHeight: number,
  options: {
    readonly side?: GlassPopupSide;
    readonly align?: GlassPopupAlign;
    readonly sideOffset?: number;
    readonly matchWidth?: boolean;
    readonly over?: "center" | "edge";
  } = {},
): PopupPosition {
  const { side = "bottom", align = "start", sideOffset = 9, matchWidth = false, over } = options;
  const rect = anchorEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 8;
  const effW = Math.max(matchWidth ? rect.width : 0, menuWidth, 180);
  const effH = Math.max(menuHeight, 48);

  if (over === "center") {
    const rawTop = rect.top + rect.height / 2 - effH / 2;
    const rawLeft = rect.left + rect.width / 2 - effW / 2;
    return {
      top: Math.max(pad, Math.min(rawTop, vh - effH - pad)),
      left: Math.max(pad, Math.min(rawLeft, vw - effW - pad)),
      minWidth: matchWidth ? rect.width : 0,
      resolvedSide: "bottom",
      anchorWidth: rect.width,
      anchorLeft: rect.left,
      anchorTop: rect.top,
      anchorBottom: rect.bottom,
    };
  }

  let resolvedSide: GlassPopupSide = side;
  if (
    side === "bottom" &&
    rect.bottom + sideOffset + effH > vh - pad &&
    rect.top - sideOffset - effH >= pad
  ) {
    resolvedSide = "top";
  } else if (
    side === "top" &&
    rect.top - sideOffset - effH < pad &&
    rect.bottom + sideOffset + effH <= vh - pad
  ) {
    resolvedSide = "bottom";
  } else if (
    side === "right" &&
    rect.right + sideOffset + effW > vw - pad &&
    rect.left - sideOffset - effW >= pad
  ) {
    resolvedSide = "left";
  } else if (
    side === "left" &&
    rect.left - sideOffset - effW < pad &&
    rect.right + sideOffset + effW <= vw - pad
  ) {
    resolvedSide = "right";
  }

  let top = 0;
  let left = 0;

  if (resolvedSide === "bottom" || resolvedSide === "top") {
    top = resolvedSide === "bottom" ? rect.bottom + sideOffset : rect.top - sideOffset - effH;
    if (align === "end") {
      left = rect.right - effW;
    } else if (align === "center") {
      left = rect.left + rect.width / 2 - effW / 2;
    } else {
      left = rect.left;
    }
  } else {
    left = resolvedSide === "right" ? rect.right + sideOffset : rect.left - sideOffset - effW;
    if (align === "end") {
      top = rect.bottom - effH;
    } else if (align === "center") {
      top = rect.top + rect.height / 2 - effH / 2;
    } else {
      top = rect.top;
    }
  }

  return {
    top: Math.max(pad, Math.min(top, vh - effH - pad)),
    left: Math.max(pad, Math.min(left, vw - effW - pad)),
    minWidth: matchWidth ? rect.width : 0,
    resolvedSide,
    anchorWidth: rect.width,
    anchorLeft: rect.left,
    anchorTop: rect.top,
    anchorBottom: rect.bottom,
  };
}

/**
 * Draws the brief `150ms` Quick liquid hourglass neck between a trigger pill and its
 * stretching listbox/dropdown panel (automatically skipped under `prefers-reduced-motion`).
 */
export function useLiquidNeckCanvas(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  open: boolean,
  anchorWidth: number,
  tempo: GlassPopupTempo = "quick",
): void {
  const rafRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || !canvas || typeof window === "undefined") {
      return;
    }
    if (
      typeof window.matchMedia === "function" &&
      (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        window.matchMedia("(prefers-reduced-transparency: reduce)").matches)
    ) {
      return;
    }

    const w = Math.max(60, Math.min(anchorWidth || 140, 260));
    const h = 10;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const dur = tempo === "quick" ? 145 : 210;
    const start = performance.now();
    const isDark = document.documentElement.classList.contains("dark");

    const draw = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (t >= 1) {
        rafRef.current = 0;
        return;
      }
      const pinch = Math.sin(t * Math.PI);
      const waist = Math.max(0.08, (1 - t) * 0.42);
      ctx.save();
      ctx.scale(dpr, dpr);
      const cx = w / 2;
      const topHalf = Math.min(w * 0.3, 42) * (1 - t * 0.45);
      const midHalf = topHalf * waist;

      ctx.beginPath();
      ctx.moveTo(cx - topHalf, 0);
      ctx.quadraticCurveTo(cx - midHalf, h * 0.5, cx - topHalf * 0.88, h);
      ctx.lineTo(cx + topHalf * 0.88, h);
      ctx.quadraticCurveTo(cx + midHalf, h * 0.5, cx + topHalf, 0);
      ctx.closePath();

      ctx.fillStyle = isDark
        ? `rgba(148, 172, 255, ${(0.22 * pinch).toFixed(3)})`
        : `rgba(45, 67, 214, ${(0.16 * pinch).toFixed(3)})`;
      ctx.fill();
      ctx.restore();
      rafRef.current = window.requestAnimationFrame(draw);
    };

    rafRef.current = window.requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== 0) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [anchorWidth, canvasRef, open, tempo]);
}

/** Moves focus through visible enabled menu/listbox items with ArrowDown / ArrowUp / Home / End. */
export function handlePopupListKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  container: HTMLElement | null,
  onClose: () => void,
): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onClose();
    return;
  }
  if (!container) {
    return;
  }
  const items = Array.from(
    container.querySelectorAll<HTMLElement>(
      '[role="option"]:not([disabled]):not([aria-disabled="true"]), [role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"])',
    ),
  ).filter((el) => !el.closest('[data-lg-submenu="true"]:not([data-open="true"])'));

  if (items.length === 0) {
    return;
  }

  const currentIdx = items.indexOf(document.activeElement as HTMLElement);
  if (event.key === "ArrowDown") {
    event.preventDefault();
    items[(currentIdx + 1) % items.length]?.focus();
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    items[(currentIdx - 1 + items.length) % items.length]?.focus();
  } else if (event.key === "Home") {
    event.preventDefault();
    items[0]?.focus();
  } else if (event.key === "End") {
    event.preventDefault();
    items[items.length - 1]?.focus();
  }
}
