import * as React from "react";
import { cn } from "@/lib/utils";

export type AppleSemanticFillKind = "info" | "success" | "warning" | "danger";

export interface AppleFillIconProps extends React.SVGProps<SVGSVGElement> {
  readonly className?: string;
}

/**
 * Unenclosed solid `.fill` sculptural Info silhouette (`i` rounded pill + dot)
 * designed to sit inside circular floating discs without nested circle-in-circle clutter.
 */
export function AppleInfoFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-[18px] shrink-0", className)}
      {...props}
    >
      <circle cx="12" cy="6.25" r="2.15" />
      <rect x="10.1" y="10.3" width="3.8" height="9.2" rx="1.9" />
    </svg>
  );
}

/**
 * Unenclosed solid `.fill` Shield Checkmark silhouette (`shield.checkmark.fill` geometry)
 * providing 4x Apple Green chromatic mass inside circular floating discs.
 */
export function AppleSuccessShieldFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-[18px] shrink-0", className)}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11.28 2.32a1.8 1.8 0 0 1 1.44 0l6.6 2.83c.68.29 1.13.96 1.13 1.7v4.78c0 4.91-3.17 8.86-7.79 10.35a1.95 1.95 0 0 1-1.32 0C6.72 20.49 3.55 16.54 3.55 11.63V6.85c0-.74.45-1.41 1.13-1.7l6.6-2.83zm4.5 7.4a.95.95 0 0 0-1.36-1.33l-3.44 3.52-1.56-1.56a.95.95 0 1 0-1.34 1.34l2.24 2.24a.95.95 0 0 0 1.35-.01l4.11-4.2z"
      />
    </svg>
  );
}

/**
 * Unenclosed solid `.fill` Rounded Warning Triangle (`exclamationmark.triangle.fill` geometry)
 * with crisp negative-space `!` cut-out.
 */
export function AppleWarningTriangleFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-[18px] shrink-0", className)}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.09 3.46c.85-1.5 3-1.5 3.82 0l7.52 13.34c.83 1.47-.23 3.3-1.91 3.3H4.48c-1.68 0-2.74-1.83-1.91-3.3l7.52-13.34zM12 8.25a1.05 1.05 0 0 0-1.05 1.05v3.8a1.05 1.05 0 1 0 2.1 0V9.3A1.05 1.05 0 0 0 12 8.25zm0 8.95a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4z"
      />
    </svg>
  );
}

/**
 * Unenclosed solid `.fill` Rounded Octagon Stop/X (`xmark.octagon.fill` geometry)
 * giving Critical/Destructive errors a distinct non-circular silhouette on Crisp White Discs.
 */
export function AppleDangerOctagonFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-[18px] shrink-0", className)}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M8.3 2.5h7.4c.48 0 .94.19 1.28.53l3.99 3.99c.34.34.53.8.53 1.28v7.4c0 .48-.19.94-.53 1.28l-3.99 3.99c-.34.34-.8.53-1.28.53H8.3c-.48 0-.94-.19-1.28-.53l-3.99-3.99A1.8 1.8 0 0 1 2.5 15.7V8.3c0-.48.19-.94.53-1.28l3.99-3.99c.34-.34.8-.53 1.28-.53zm1.33 6.3a.95.95 0 0 0-1.34 1.34L10.66 12.5l-2.37 2.36a.95.95 0 1 0 1.34 1.34L12 13.84l2.37 2.36a.95.95 0 0 0 1.34-1.34L13.34 12.5l2.37-2.36a.95.95 0 0 0-1.34-1.34L12 11.16 9.63 8.8z"
      />
    </svg>
  );
}

/** Solid `.fill` Camera silhouette (`video.fill` geometry) for Barcode Scanner & Floating Pills. */
export function AppleCameraFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <rect x="2.5" y="6" width="13.5" height="12" rx="3.2" />
      <path d="M17.2 10.1l3.6-2.25c.78-.49 1.7.07 1.7.99v6.32c0 .92-.92 1.48-1.7.99l-3.6-2.25v-3.8z" />
    </svg>
  );
}

/** Solid `.fill` Printer silhouette (`printer.fill` geometry) for Invoice & Receipt Print Toolbars. */
export function ApplePrinterFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h7A1.5 1.5 0 0 1 17 3.5V6H7V3.5z" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M4.75 7.5A2.75 2.75 0 0 0 2 10.25v5A2.25 2.25 0 0 0 4.25 17.5H6v3A1.5 1.5 0 0 0 7.5 22h9a1.5 1.5 0 0 0 1.5-1.5v-3h1.75A2.25 2.25 0 0 0 22 15.25v-5a2.75 2.75 0 0 0-2.75-2.75H4.75zm12.75 3.25a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM8 15.5h8v4.5H8v-4.5z"
      />
    </svg>
  );
}

/** Solid `.fill` Barcode Scanner silhouette (rounded finder brackets + bold solid bars). */
export function AppleBarcodeFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <path d="M4.5 3.75A2.75 2.75 0 0 0 1.75 6.5v2a.9.9 0 0 0 1.8 0v-2c0-.52.43-.95.95-.95h2a.9.9 0 0 0 0-1.8h-2zm13 0a.9.9 0 0 0 0 1.8h2c.52 0 .95.43.95.95v2a.9.9 0 0 0 1.8 0v-2a2.75 2.75 0 0 0-2.75-2.75h-2zM2.65 14.6a.9.9 0 0 0-.9.9v2a2.75 2.75 0 0 0 2.75 2.75h2a.9.9 0 0 0 0-1.8h-2a.95.95 0 0 1-.95-.95v-2a.9.9 0 0 0-.9-.9zm18.7 0a.9.9 0 0 0-.9.9v2c0 .52-.43.95-.95.95h-2a.9.9 0 0 0 0 1.8h2a2.75 2.75 0 0 0 2.75-2.75v-2a.9.9 0 0 0-.9-.9z" />
      <rect x="5.5" y="7.25" width="2.2" height="9.5" rx="0.9" />
      <rect x="9.1" y="7.25" width="1.5" height="9.5" rx="0.75" />
      <rect x="12" y="7.25" width="2.5" height="9.5" rx="0.9" />
      <rect x="16" y="7.25" width="2.3" height="9.5" rx="0.9" />
    </svg>
  );
}

/** Solid `.fill` Pause silhouette (`pause.fill` geometry) for Hold Cart / Pause pills. */
export function ApplePauseFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <rect x="6" y="4.5" width="4.2" height="15" rx="1.8" />
      <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.8" />
    </svg>
  );
}

/** Solid `.fill` 3-dot ellipsis (`ellipsis` geometry) for Smoked Glass pills. */
export function AppleDotsFillIcon({ className, ...props }: AppleFillIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      <circle cx="6" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="18" cy="12" r="2" />
    </svg>
  );
}

export function AppleSemanticFillGlyph({
  kind,
  className,
}: {
  readonly kind: AppleSemanticFillKind;
  readonly className?: string;
}) {
  switch (kind) {
    case "success":
      return <AppleSuccessShieldFillIcon className={className} />;
    case "warning":
      return <AppleWarningTriangleFillIcon className={className} />;
    case "danger":
      return <AppleDangerOctagonFillIcon className={className} />;
    case "info":
    default:
      return <AppleInfoFillIcon className={className} />;
  }
}
