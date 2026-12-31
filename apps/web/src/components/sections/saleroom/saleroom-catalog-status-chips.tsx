"use client";

import {
  type SaleroomCatalogStatus,
  buildSaleroomStatusHref,
  parseSaleroomCatalogStatus,
  saleroomStatusOptions,
} from "@/lib/marketing/saleroom-catalog-status";
import type { SaleroomStatusCounts } from "@/lib/marketing/saleroom-status-counts";
import { FilterChipLink } from "@auction/ui/lax/filter-chip";
import { SegmentedLinks } from "@auction/ui/lax/tab-nav";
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
  /** Withdrawn lots in the sale; the "Withdrawn" option is offered only when there are some. */
  withdrawnLotCount?: number;
  /** Called after a status link is selected (e.g. close mobile sheet). */
  onSelect?: () => void;
};

export function SaleroomCatalogStatusChips({
  basePath,
  layout = "strip",
  className,
  counts = null,
  withdrawnLotCount = 0,
  onSelect,
}: SaleroomCatalogStatusChipsProps) {
  const params = useSearchParams();
  const searchParams = new URLSearchParams(params?.toString() ?? "");
  const active = parseSaleroomCatalogStatus(searchParams.get("status"));
  const options = saleroomStatusOptions(withdrawnLotCount, active);

  if (layout === "list") {
    return (
      <nav aria-label="Lot status" className={cn("flex flex-col gap-2", className)}>
        {options.map((option) => (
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
      items={options.map((option) => ({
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

/** The count of a status; nothing when the lots were not counted. */
function countOf(status: SaleroomCatalogStatus, counts: SaleroomStatusCounts | null) {
  if (!counts) return {};
  return { count: counts[status], countLabel: "lots" };
}
