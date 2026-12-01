"use client";

import {
  SALEROOM_CATALOG_STATUS_OPTIONS,
  type SaleroomCatalogStatus,
  buildSaleroomStatusHref,
  parseSaleroomCatalogStatus,
} from "@/lib/marketing/saleroom-catalog-status";
import type { SaleroomStatusCounts } from "@/lib/marketing/saleroom-status-counts";
import { FilterChipLink } from "@auction/ui/lax/filter-chip";
import { SegmentedLinks } from "@auction/ui/lax/tabs";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

export type SaleroomCatalogStatusChipsProps = {
  /** Path of the current saleroom (e.g. `/sales/abc/123`). */
  basePath: string;
  /** Horizontal strip (toolbar) or vertical list (filter sheet). */
  layout?: "strip" | "list";
  className?: string;
  /** Lots per status, shown in the strip; null (or left out) when they could not be counted. */
  counts?: SaleroomStatusCounts | null;
  /** Called after a status link is selected (e.g. close mobile sheet). */
  onSelect?: () => void;
};

export function SaleroomCatalogStatusChips({
  basePath,
  layout = "strip",
  className,
  counts = null,
  onSelect,
}: SaleroomCatalogStatusChipsProps) {
  const params = useSearchParams();
  const searchParams = new URLSearchParams(params?.toString() ?? "");
  const active = parseSaleroomCatalogStatus(searchParams.get("status"));

  if (layout === "list") {
    return (
      <nav aria-label="Lot status" className={cn("flex flex-col gap-2", className)}>
        {SALEROOM_CATALOG_STATUS_OPTIONS.map((option) => (
          <FilterChipLink
            key={option.value}
            href={buildSaleroomStatusHref(basePath, option.value, searchParams)}
            Link={Link}
            scroll={false}
            layout="row"
            selected={active === option.value}
            {...(onSelect ? { onClick: onSelect } : {})}
          >
            {option.label}
          </FilterChipLink>
        ))}
      </nav>
    );
  }

  return (
    <SegmentedLinks
      label="Lot status"
      activeId={active}
      Link={Link}
      scroll={false}
      items={SALEROOM_CATALOG_STATUS_OPTIONS.map((option) => ({
        id: option.value,
        label: option.label,
        href: buildSaleroomStatusHref(basePath, option.value, searchParams),
        ...countOf(option.value, counts),
        ...(option.value === "live" ? { leading: <LiveDot /> } : {}),
      }))}
      {...(className ? { className } : {})}
      {...(onSelect ? { onSelect } : {})}
    />
  );
}

/** The live dot: the kit's live colour, so "Live" reads the same here as on a badge. */
function LiveDot() {
  return <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--lax-live-dot)]" />;
}

/** The count of a status: "All" is every counted lot; nothing when the lots were not counted. */
function countOf(status: SaleroomCatalogStatus, counts: SaleroomStatusCounts | null) {
  if (!counts) return {};
  const count = status === "all" ? counts.live + counts.upcoming + counts.ended : counts[status];
  return { count, countLabel: "lots" };
}
