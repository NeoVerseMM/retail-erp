"use client";

import { useState } from "react";
import { getShopMonogram } from "@/components/erp-shell/shop-monogram";
import { isValidShopLogoDataUrl } from "@/features/settings/shop-logo-helpers";
import { containsMyanmarScript, myanmarScriptClassName } from "@/i18n/helpers";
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

export function ShopBrandMark({ name, logoUrl, size = "sm", className }: ShopBrandMarkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const validUrl = isValidShopLogoDataUrl(logoUrl) && failedSrc !== logoUrl ? logoUrl : null;
  const sizeClass = SIZE_CLASSES[size];

  if (validUrl) {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden bg-transparent",
          sizeClass,
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-testid="shop-brand-logo"
          src={validUrl}
          alt={name}
          className="block size-full object-contain"
          onError={() => setFailedSrc(validUrl)}
        />
      </span>
    );
  }

  const monogram = getShopMonogram(name);
  const isMyanmarMonogram = containsMyanmarScript(monogram);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "erp-btn-primary inline-flex shrink-0 items-center justify-center border",
        sizeClass,
        myanmarScriptClassName(monogram),
        isMyanmarMonogram ? "font-semibold" : "font-bold tracking-tight",
        "text-[var(--accent-primary-ink)]",
        className,
      )}
    >
      {monogram}
    </span>
  );
}
