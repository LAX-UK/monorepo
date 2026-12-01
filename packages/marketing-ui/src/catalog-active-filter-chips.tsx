"use client";

import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/components/button";
import { RemovableFilterChip } from "@auction/ui/lax";
import Link from "next/link";
import { MarketingChipStrip } from "./marketing-chip-strip.js";

export type CatalogActiveFilterChip = {
  key: string;
  label: string;
  removeHref: string;
};

type CatalogActiveFilterChipsProps = {
  chips: CatalogActiveFilterChip[];
  clearHref?: string;
  pending?: boolean;
  className?: string;
  onNavigate?: (href: string) => void;
};

/** Hook for per-product accent overrides of applied chips (Shop draws its accent edge on it). */
const APPLIED_CHIP_CLASS = "catalog-filter-chip";

/** Shared removable active-filter chip strip for marketing catalogues. */
export function CatalogActiveFilterChips({
  chips,
  clearHref,
  pending = false,
  className,
  onNavigate,
}: CatalogActiveFilterChipsProps) {
  if (chips.length === 0) return null;

  const clearClassName = cn(
    "min-h-11 px-2 font-body text-sm font-medium text-link underline-offset-4 hover:underline disabled:opacity-60",
    FOCUS_RING,
  );

  return (
    <MarketingChipStrip
      wrapOnDesktop
      aria-label="Active filters"
      className={cn(
        "mb-4 md:mb-6",
        pending && "opacity-70 motion-safe:transition-opacity",
        className,
      )}
    >
      {chips.map((chip) =>
        onNavigate ? (
          <RemovableFilterChip
            key={chip.key}
            label={chip.label}
            disabled={pending}
            onRemove={() => onNavigate(chip.removeHref)}
            className={APPLIED_CHIP_CLASS}
          />
        ) : (
          <RemovableFilterChip
            key={chip.key}
            label={chip.label}
            href={chip.removeHref}
            Link={Link}
            scroll={false}
            className={APPLIED_CHIP_CLASS}
          />
        ),
      )}
      {clearHref ? (
        onNavigate ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => onNavigate(clearHref)}
            className={clearClassName}
          >
            Clear all
          </Button>
        ) : (
          <Button type="button" variant="ghost" asChild className={clearClassName}>
            <Link href={clearHref} scroll={false}>
              Clear all
            </Link>
          </Button>
        )
      ) : null}
    </MarketingChipStrip>
  );
}
