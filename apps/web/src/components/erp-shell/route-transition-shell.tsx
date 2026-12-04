"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { usePreferences } from "@/providers/preferences-provider";

interface RouteTransitionShellProps {
  readonly children: ReactNode;
}

/**
 * Applies a calm, compositor-only route orientation transition (`--motion-page`,
 * `--ease-enter`, `--motion-distance-sm`) strictly on subsequent client-side
 * pathname transitions inside `<main>`, keeping the outer shell chrome static.
 *
 * - Initial SSR hydration and deep-link loads paint immediately (zero flash).
 * - Never unmounts or delays destination content, preserving Back/Forward UX.
 * - Cleans up the animation class on `animationend` so no persistent `transform`
 *   containing block ever traps `position: fixed` descendants (e.g., POS bar).
 * - Disabled completely when OS or app reduced-motion is active.
 */
export function RouteTransitionShell({ children }: RouteTransitionShellProps) {
  const pathname = usePathname();
  const { isReducedMotion } = usePreferences();
  const containerRef = useRef<HTMLDivElement>(null);
  const previousPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = previousPathnameRef.current;
    previousPathnameRef.current = pathname;

    if (prev === null || prev === pathname || isReducedMotion) {
      return;
    }

    const node = containerRef.current;
    if (!node) {
      return;
    }

    node.classList.remove("erp-route-enter");
    // Restart the compositor keyframe cleanly on rapid route switches.
    void node.offsetWidth;
    node.classList.add("erp-route-enter");

    const handleAnimationEnd = (event: AnimationEvent) => {
      if (event.target === node) {
        node.classList.remove("erp-route-enter");
      }
    };
    node.addEventListener("animationend", handleAnimationEnd);
    return () => {
      node.removeEventListener("animationend", handleAnimationEnd);
    };
  }, [isReducedMotion, pathname]);

  return (
    <div ref={containerRef} data-testid="erp-route-transition" className="min-w-0">
      {children}
    </div>
  );
}
