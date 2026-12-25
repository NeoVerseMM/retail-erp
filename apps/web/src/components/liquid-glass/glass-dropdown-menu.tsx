"use client";

import { Slot } from "@radix-ui/react-slot";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import {
  computePopupPosition,
  handlePopupListKeyDown,
  isCoarsePointer,
  isKeyboardClick,
  useLiquidNeckCanvas,
  type GlassPopupAlign,
  type GlassPopupSide,
  type GlassPopupTempo,
  type PopupPosition,
} from "./glass-popup-utils";
import { GlassSurface } from "./glass-surface";

interface DropdownContextValue {
  readonly open: boolean;
  readonly setOpen: (next: boolean) => void;
  readonly close: (restoreFocus?: boolean) => void;
  readonly triggerRef: RefObject<HTMLElement | null>;
  readonly over?: "center" | "edge";
  readonly tempo: GlassPopupTempo;
  readonly menuId: string;
}

const DropdownContext = createContext<DropdownContextValue | null>(null);

function useDropdownContext(): DropdownContextValue {
  const ctx = useContext(DropdownContext);
  if (!ctx) {
    throw new Error("GlassDropdownMenu sub-components must be used within <GlassDropdownMenu>");
  }
  return ctx;
}

export interface GlassDropdownMenuProps {
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  /** `center` unfolds around the trigger; omit for Quick Stretch-and-Snap neck opening. */
  readonly over?: "center" | "edge";
  readonly tempo?: GlassPopupTempo;
}

/**
 * Liquid Glass v3.4 `GlassDropdownMenu` — contextual action menu opening at Quick tempo
 * (`230ms` open / `185ms` close), either unfolding over the trigger (`over="center"`) or
 * stretching cleanly out of a button or `GlassButtonGroup` on a liquid neck.
 */
export function GlassDropdownMenu({
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  over,
  tempo = "quick",
}: GlassDropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const triggerRef = useRef<HTMLElement | null>(null);
  const menuId = useId();

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );

  const close = useCallback(
    (restoreFocus = false) => {
      setOpen(false);
      if (restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [setOpen],
  );

  return (
    <DropdownContext.Provider value={{ open, setOpen, close, triggerRef, over, tempo, menuId }}>
      {children}
    </DropdownContext.Provider>
  );
}

export interface GlassDropdownMenuTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly asChild?: boolean;
}

export function GlassDropdownMenuTrigger({
  asChild = false,
  className,
  onClick,
  onKeyDown,
  children,
  ...props
}: GlassDropdownMenuTriggerProps) {
  const { open, setOpen, triggerRef, menuId } = useDropdownContext();
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      ref={(node: HTMLElement | null) => {
        triggerRef.current = node;
      }}
      type={asChild ? undefined : "button"}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={menuId}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          setOpen(!open);
        }
      }}
      onKeyDown={(event: React.KeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(event);
        if (
          !event.defaultPrevented &&
          (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")
        ) {
          if (!open) {
            event.preventDefault();
            setOpen(true);
          }
        }
      }}
      className={
        asChild
          ? className
          : cn(
              "erp-picker-trigger erp-picker-btn erp-input-tactile erp-type-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1 ps-3 pe-2.5 font-medium whitespace-nowrap text-[var(--text-primary)] transition-[background-color,border-color,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)] hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] [&>svg]:block [&>svg]:size-3.5 [&>svg]:shrink-0",
              className,
            )
      }
      {...props}
    >
      {children}
    </Comp>
  );
}

export interface GlassDropdownMenuContentProps extends HTMLAttributes<HTMLDivElement> {
  readonly align?: GlassPopupAlign;
  readonly side?: Extract<GlassPopupSide, "bottom" | "top">;
  readonly sideOffset?: number;
}

export function GlassDropdownMenuContent({
  align = "end",
  side = "bottom",
  sideOffset = 9,
  className,
  children,
  ...props
}: GlassDropdownMenuContentProps) {
  const { open, close, triggerRef, over, tempo, menuId } = useDropdownContext();
  const popupRef = useRef<HTMLDivElement>(null);
  const neckRef = useRef<HTMLCanvasElement>(null);
  const [pos, setPos] = useState<PopupPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<{
    readonly host: Element | null;
    readonly offsetTop: number;
    readonly offsetLeft: number;
  }>({ host: null, offsetTop: 0, offsetLeft: 0 });
  const [keepMounted, setKeepMounted] = useState(false);
  const rendered = open || keepMounted;

  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => setKeepMounted(true));
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => setKeepMounted(false), tempo === "quick" ? 190 : 250);
    return () => window.clearTimeout(timer);
  }, [open, tempo]);

  const updatePos = useCallback(() => {
    const anchor = triggerRef.current;
    const popup = popupRef.current;
    if (!anchor) return;
    const hostDialog = anchor.closest("dialog");
    if (hostDialog && getComputedStyle(hostDialog).transform !== "none") {
      const dialogRect = hostDialog.getBoundingClientRect();
      setPortalTarget({
        host: hostDialog,
        offsetTop: dialogRect.top,
        offsetLeft: dialogRect.left,
      });
    } else {
      setPortalTarget({ host: hostDialog, offsetTop: 0, offsetLeft: 0 });
    }
    setPos(
      computePopupPosition(anchor, popup?.offsetWidth ?? 210, popup?.offsetHeight ?? 160, {
        side,
        align,
        sideOffset,
        over,
      }),
    );
  }, [align, over, side, sideOffset, triggerRef]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    updatePos();
    const raf = window.requestAnimationFrame(() => {
      updatePos();
      if (!isCoarsePointer()) {
        popupRef.current
          ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
          ?.focus({ preventScroll: true });
      }
    });
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, rendered, updatePos]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popupRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      close(false);
    };
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onDocumentKeyDown);
    };
  }, [close, open, triggerRef]);

  useLiquidNeckCanvas(neckRef, open && !over, pos?.anchorWidth ?? 120, tempo);

  if (!rendered || typeof document === "undefined") {
    return null;
  }

  const portalHost = portalTarget.host ?? document.body;

  return createPortal(
    <>
      {!over && pos && pos.resolvedSide === "bottom" ? (
        <canvas
          ref={neckRef}
          aria-hidden="true"
          style={{
            position: "fixed",
            top: `${pos.anchorBottom - portalTarget.offsetTop}px`,
            left: `${pos.anchorLeft - portalTarget.offsetLeft}px`,
            width: `${Math.max(48, Math.min(pos.anchorWidth, 240))}px`,
            height: "10px",
            zIndex: 69,
            pointerEvents: "none",
          }}
        />
      ) : null}
      <div
        ref={popupRef}
        id={menuId}
        role="menu"
        data-lg-popup="true"
        data-lg-mode={over ? "unfold" : "neck"}
        data-lg-tempo={tempo}
        data-lg-side={pos?.resolvedSide ?? side}
        data-open={open ? "true" : "false"}
        onKeyDown={(event) => handlePopupListKeyDown(event, popupRef.current, () => close(true))}
        style={{
          position: "fixed",
          top: pos ? `${pos.top - portalTarget.offsetTop}px` : "-9999px",
          left: pos ? `${pos.left - portalTarget.offsetLeft}px` : "-9999px",
          zIndex: 70,
        }}
        className={cn(
          "erp-lg-popup erp-lg-host erp-mist-overlay max-h-[min(22rem,calc(100dvh-2rem))] min-w-[13rem] max-w-[min(19rem,calc(100vw-1rem))] overflow-y-auto rounded-[var(--radius-card)] p-1.5",
          className,
        )}
        {...props}
      >
        <GlassSurface kind="frosted" radius={18} interactive={false} />
        <div className="relative z-10 flex flex-col gap-0.5">{children}</div>
      </div>
    </>,
    portalHost,
  );
}

export interface GlassDropdownMenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon?: ReactNode;
  readonly shortcut?: string;
  readonly destructive?: boolean;
  readonly closeOnSelect?: boolean;
  readonly onSelect?: () => void;
  readonly index?: number;
}

export function GlassDropdownMenuItem({
  icon,
  shortcut,
  destructive = false,
  closeOnSelect = true,
  onSelect,
  index = 0,
  disabled,
  className,
  children,
  onClick,
  ...props
}: GlassDropdownMenuItemProps) {
  const { close } = useDropdownContext();

  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      style={{ "--lg-i": index } as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
        if (!event.defaultPrevented) {
          onSelect?.();
          if (closeOnSelect) {
            close(isKeyboardClick(event));
          }
        }
      }}
      className={cn(
        "erp-lg-menu-item erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-1.5 text-left transition-colors duration-[var(--motion-micro)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
        destructive
          ? "erp-lg-menu-item-danger text-[var(--status-danger-fg)]"
          : "text-[var(--text-primary)]",
        className,
      )}
      {...props}
    >
      <span className="inline-flex min-w-0 flex-1 items-center gap-2">
        {icon ? (
          <span
            aria-hidden="true"
            className="inline-flex size-4 shrink-0 items-center justify-center opacity-85 [&>svg]:block [&>svg]:size-4 [&>svg]:shrink-0"
          >
            {icon}
          </span>
        ) : null}
        <span className="truncate">{children}</span>
      </span>
      {shortcut ? (
        <kbd className="erp-type-caption shrink-0 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono font-semibold text-[var(--text-muted)]">
          {shortcut}
        </kbd>
      ) : null}
    </button>
  );
}

export function GlassDropdownMenuSeparator({ className }: { readonly className?: string }) {
  return (
    <div role="separator" className={cn("my-1 mx-2 h-px bg-[var(--border-subtle)]", className)} />
  );
}

/** Connected optical capsule grouping related toolbar buttons & `•••` overflow triggers. */
export function GlassButtonGroup({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      className={cn(
        "erp-lg-host inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] items-center gap-0.5 rounded-[var(--radius-pill)] border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-0.5 shadow-[var(--elevation-card)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function GlassButtonGroupItem({
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "erp-type-label inline-flex self-stretch cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 font-medium whitespace-nowrap text-[var(--text-primary)] transition-[background-color,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)] hover:bg-[var(--bg-surface-muted)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-45 [&>svg]:block [&>svg]:size-3.5 [&>svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function GlassButtonGroupSeparator({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("mx-0.5 h-3.5 w-px bg-[var(--border-subtle)]", className)}
    />
  );
}
