"use client";

import { useState } from "react";
import { isValidShopLogoDataUrl } from "@/features/settings/shop-logo-helpers";
import { cn } from "@/lib/utils";

interface ShopBrandMarkProps {
  readonly name: string;
  readonly logoUrl?: string | null;
  readonly size?: "sm" | "md" | "lg";
  readonly className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ShopBrandMarkProps["size"]>, string> = {
  sm: "size-6.5 rounded-[var(--radius-control-web)] erp-type-label",
  md: "size-8 rounded-[var(--radius-control-web)] erp-type-navigation-label",
  lg: "size-12 rounded-[var(--radius-md)] erp-type-subsection-title",
};

function getShopMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
  }
  const single = words[0] ?? "";
  if (single.length >= 2) {
    return single.slice(0, 2).toUpperCase();
  }
  if (single.length === 1) {
    return single.toUpperCase();
  }
  return "ER";
}

export function ShopBrandMark({ name, logoUrl, size = "sm", className }: ShopBrandMarkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const validUrl = isValidShopLogoDataUrl(logoUrl) && failedSrc !== logoUrl ? logoUrl : null;
  const sizeClass = SIZE_CLASSES[size];

  if (validUrl) {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden border border-[var(--border-subtle)] bg-white p-0.5",
          sizeClass,
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-testid="shop-brand-logo"
          src={validUrl}
          alt={name}
          className="size-full object-contain"
          onError={() => setFailedSrc(validUrl)}
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-[var(--accent-primary)]",
        sizeClass,
        "leading-none font-bold text-[var(--accent-primary-ink)]",
        className,
      )}
    >
      {getShopMonogram(name)}
    </span>
  );
}
