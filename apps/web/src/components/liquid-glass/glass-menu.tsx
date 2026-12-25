"use client";

import { Slot } from "@radix-ui/react-slot";
import { Check, ChevronRight } from "lucide-react";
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
  type GlassPopupAlign,
  type GlassPopupSide,
  type GlassPopupTempo,
  type PopupPosition,
} from "./glass-popup-utils";
import { GlassSurface } from "./glass-surface";

interface GlassMenuContextValue {
  readonly open: boolean;
  readonly setOpen: (next: boolean) => void;
  readonly close: (restoreFocus?: boolean) => void;
  readonly triggerRef: RefObject<HTMLElement | null>;
  readonly tempo: GlassPopupTempo;
  readonly menuId: string;
}

const GlassMenuContext = createContext<GlassMenuContextValue | null>(null);

function useGlassMenuContext(): GlassMenuContextValue {
  const ctx = useContext(GlassMenuContext);
  if (!ctx) {
    throw new Error("GlassMenu sub-components must be used within <GlassMenu>");
  }
  return ctx;
}

interface RadioGroupContextValue {
  readonly value: string;
  readonly onValueChange: (next: string) => void;
}
const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

interface SubMenuContextValue {
  readonly open: boolean;
  readonly setOpen: (next: boolean) => void;
}
const SubMenuContext = createContext<SubMenuContextValue | null>(null);

export interface GlassMenuProps {
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly tempo?: GlassPopupTempo;
}

/**
 * Liquid Glass v3.4 `GlassMenu` — structured menu pouring directionally from its trigger
 * at Quick tempo (`230ms` open / `185ms` close), supporting checkbox items, radio groups,
 * labeled groups, keyboard shortcuts, and single-level submenus.
 */
export function GlassMenu({
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  tempo = "quick",
}: GlassMenuProps) {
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
    <GlassMenuContext.Provider value={{ open, setOpen, close, triggerRef, tempo, menuId }}>
      {children}
    </GlassMenuContext.Provider>
  );
}

export interface GlassMenuTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly asChild?: boolean;
}

export function GlassMenuTrigger({
  asChild = false,
  className,
  onClick,
  onKeyDown,
  children,
  ...props
}: GlassMenuTriggerProps) {
  const { open, setOpen, triggerRef, menuId } = useGlassMenuContext();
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
              "erp-picker-trigger erp-picker-btn erp-input-tactile erp-type-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1 ps-3 pe-3.5 font-medium whitespace-nowrap text-[var(--text-primary)] transition-[background-color,border-color,opacity,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)] hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)] active:scale-[var(--motion-scale-press)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] [&>svg]:block [&>svg]:size-3.5 [&>svg]:shrink-0",
              open && "opacity-45 scale-[0.95]",
              className,
            )
      }
      {...props}
    >
      {children}
    </Comp>
  );
}

export interface GlassMenuContentProps extends HTMLAttributes<HTMLDivElement> {
  readonly side?: GlassPopupSide;
  readonly align?: GlassPopupAlign;
  readonly sideOffset?: number;
}

export function GlassMenuContent({
  side = "bottom",
  align = "start",
  sideOffset = 8,
  className,
  children,
  ...props
}: GlassMenuContentProps) {
  const { open, close, triggerRef, tempo, menuId } = useGlassMenuContext();
  const popupRef = useRef<HTMLDivElement>(null);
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
      computePopupPosition(anchor, popup?.offsetWidth ?? 228, popup?.offsetHeight ?? 200, {
        side,
        align,
        sideOffset,
      }),
    );
  }, [align, side, sideOffset, triggerRef]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    updatePos();
    const raf = window.requestAnimationFrame(() => {
      updatePos();
      if (!isCoarsePointer()) {
        popupRef.current
          ?.querySelector<HTMLElement>(
            '[role="menuitem"]:not([disabled]), [role="menuitemcheckbox"]:not([disabled]), [role="menuitemradio"]:not([disabled])',
          )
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

  if (!rendered || typeof document === "undefined") {
    return null;
  }

  const portalHost = portalTarget.host ?? document.body;

  return createPortal(
    <div
      ref={popupRef}
      id={menuId}
      role="menu"
      data-lg-popup="true"
      data-lg-mode="grow"
      data-lg-tempo={tempo}
      data-lg-side={pos?.resolvedSide ?? side}
      data-lg-align={align}
      data-open={open ? "true" : "false"}
      onKeyDown={(event) => handlePopupListKeyDown(event, popupRef.current, () => close(true))}
      style={{
        position: "fixed",
        top: pos ? `${pos.top - portalTarget.offsetTop}px` : "-9999px",
        left: pos ? `${pos.left - portalTarget.offsetLeft}px` : "-9999px",
        zIndex: 70,
      }}
      className={cn(
        "erp-lg-popup erp-lg-host erp-mist-overlay max-h-[min(22rem,calc(100dvh-2rem))] min-w-[14rem] max-w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-[var(--radius-card)] p-1.5",
        className,
      )}
      {...props}
    >
      <GlassSurface kind="frosted" radius={18} interactive={false} />
      <div className="relative z-10 flex flex-col gap-0.5">{children}</div>
    </div>,
    portalHost,
  );
}

export function GlassMenuGroup({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div role="group" className={cn("flex flex-col gap-0.5", className)}>
      {children}
    </div>
  );
}

export function GlassMenuLabel({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        "erp-lg-menu-group-label erp-type-caption px-2.5 pt-1.5 pb-1 font-semibold uppercase",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function GlassMenuSeparator({ className }: { readonly className?: string }) {
  return (
    <div role="separator" className={cn("my-1 mx-2 h-px bg-[var(--border-subtle)]", className)} />
  );
}

export interface GlassMenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly icon?: ReactNode;
  readonly shortcut?: string;
  readonly destructive?: boolean;
  readonly closeOnSelect?: boolean;
  readonly onSelect?: () => void;
  readonly index?: number;
}

export function GlassMenuItem({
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
}: GlassMenuItemProps) {
  const { close } = useGlassMenuContext();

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

export interface GlassMenuCheckboxItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly checked: boolean;
  readonly onCheckedChange: (nextChecked: boolean) => void;
  readonly index?: number;
}

export function GlassMenuCheckboxItem({
  checked,
  onCheckedChange,
  index = 0,
  disabled,
  className,
  children,
  ...props
}: GlassMenuCheckboxItemProps) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      disabled={disabled}
      style={{ "--lg-i": index } as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        onCheckedChange(!checked);
      }}
      className={cn(
        "erp-lg-menu-item erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-1.5 text-left transition-colors duration-[var(--motion-micro)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
        checked
          ? "font-semibold text-[var(--accent-interactive)]"
          : "font-medium text-[var(--text-primary)]",
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center">
        {checked ? (
          <Check
            className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
            strokeWidth={2.25}
          />
        ) : null}
      </span>
    </button>
  );
}

export function GlassMenuRadioGroup({
  value,
  onValueChange,
  children,
}: {
  readonly value: string;
  readonly onValueChange: (nextValue: string) => void;
  readonly children: ReactNode;
}) {
  return (
    <RadioGroupContext.Provider value={{ value, onValueChange }}>
      <div role="group" className="flex flex-col gap-0.5">
        {children}
      </div>
    </RadioGroupContext.Provider>
  );
}

export interface GlassMenuRadioItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly value: string;
  readonly index?: number;
}

export function GlassMenuRadioItem({
  value,
  index = 0,
  disabled,
  className,
  children,
  ...props
}: GlassMenuRadioItemProps) {
  const ctx = useContext(RadioGroupContext);
  const checked = ctx?.value === value;

  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      disabled={disabled}
      style={{ "--lg-i": index } as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        ctx?.onValueChange(value);
      }}
      className={cn(
        "erp-lg-menu-item erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-1.5 text-left transition-colors duration-[var(--motion-micro)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
        checked
          ? "font-semibold text-[var(--accent-interactive)]"
          : "font-medium text-[var(--text-primary)]",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border-[1.5px]",
          checked ? "border-[var(--accent-interactive)]" : "border-[var(--border-default)]",
        )}
      >
        {checked ? <span className="size-1.5 rounded-full bg-[var(--accent-interactive)]" /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

export function GlassMenuSub({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <SubMenuContext.Provider value={{ open, setOpen }}>
      <div
        className="relative"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") {
            setOpen(true);
          }
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") {
            setOpen(false);
          }
        }}
      >
        {children}
      </div>
    </SubMenuContext.Provider>
  );
}

export function GlassMenuSubTrigger({
  icon,
  children,
  index = 0,
  className,
}: {
  readonly icon?: ReactNode;
  readonly children: ReactNode;
  readonly index?: number;
  readonly className?: string;
}) {
  const sub = useContext(SubMenuContext);

  return (
    <button
      type="button"
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={sub?.open ?? false}
      style={{ "--lg-i": index } as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        sub?.setOpen(!sub.open);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          sub?.setOpen(true);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          sub?.setOpen(false);
        }
      }}
      className={cn(
        "erp-lg-menu-item erp-type-navigation-label flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] px-2.5 py-1.5 text-left text-[var(--text-primary)] transition-colors duration-[var(--motion-micro)] focus-visible:outline-none",
        className,
      )}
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
      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 opacity-70" />
    </button>
  );
}

export function GlassMenuSubContent({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const sub = useContext(SubMenuContext);
  const open = sub?.open ?? false;

  if (!open) {
    return null;
  }

  return (
    <div
      role="menu"
      data-lg-submenu="true"
      data-open="true"
      className={cn(
        "erp-lg-host erp-lg-submenu-panel mt-1 rounded-[var(--radius-card)] p-1.5 sm:absolute sm:top-[-6px] sm:left-[calc(100%+8px)] sm:mt-0 sm:min-w-[11.5rem]",
        className,
      )}
    >
      <GlassSurface kind="frosted" radius={18} interactive={false} />
      <div className="relative z-10 flex flex-col gap-0.5">{children}</div>
    </div>
  );
}
