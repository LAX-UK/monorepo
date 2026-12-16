"use client";

import { MarketingChipStrip } from "@/components/marketing/marketing-chip-strip";
import { type ArchiveSortMode, archiveSortLabel } from "@/lib/archive/build-archive-params";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { FilterChip } from "@auction/ui/lax/filter-chip";
import { RadioGroup } from "@auction/ui/lax/radio-group";
import { RadioOption } from "@auction/ui/lax/radio-option";
import { cn } from "@auction/ui/lib/utils";
import { useId } from "react";
import { useArchiveFilterNavigation } from "./use-archive-filter-navigation";

type Category = { id: string; name: string };

const SORT_OPTIONS: { value: ArchiveSortMode; label: string }[] = [
  { value: "hammer", label: archiveSortLabel("hammer") },
  { value: "recent", label: archiveSortLabel("recent") },
  { value: "artist", label: archiveSortLabel("artist") },
];

type Props = {
  categories: Category[];
  /** Years in which a sale with results closed; the year group is hidden for fewer than two. */
  years: readonly number[];
  onSelect?: () => void;
  className?: string;
};

/** Archive filter controls for the mobile sheet (year, medium, sort). */
export function ArchiveFilterSheetBody({ categories, years, onSelect, className }: Props) {
  const { pending, setParams, searchParams } = useArchiveFilterNavigation();
  const legendId = useId();

  const year = searchParams.get("year") ?? "all";
  const categoryId = searchParams.get("categoryId") ?? "";
  const sort = (searchParams.get("sort") ?? "hammer") as ArchiveSortMode;

  const select = (updates: Record<string, string>) => {
    setParams(updates);
    onSelect?.();
  };

  return (
    <div className={cn("space-y-8", className)} aria-busy={pending || undefined}>
      {years.length > 1 ? (
        <div className="space-y-3">
          <p className="font-label text-xs text-on-surface-variant">Lot year</p>
          <MarketingChipStrip aria-label="Lot year">
            <FilterChip
              selected={year === "all"}
              pending={pending}
              onClick={() => select({ year: "all" })}
            >
              All time
            </FilterChip>
            {years.map((y) => (
              <FilterChip
                key={y}
                selected={year === String(y)}
                pending={pending}
                onClick={() => select({ year: String(y) })}
              >
                {y}
              </FilterChip>
            ))}
          </MarketingChipStrip>
        </div>
      ) : null}

      {categories.length > 1 ? (
        <div className="space-y-3">
          <p className="font-label text-xs text-on-surface-variant">Medium</p>
          <MarketingChipStrip aria-label="Medium">
            <FilterChip
              selected={categoryId === ""}
              pending={pending}
              onClick={() => select({ categoryId: "" })}
            >
              All media
            </FilterChip>
            {categories.map((c) => (
              <FilterChip
                key={c.id}
                selected={categoryId === c.id}
                pending={pending}
                onClick={() => select({ categoryId: c.id })}
              >
                {c.name}
              </FilterChip>
            ))}
          </MarketingChipStrip>
        </div>
      ) : null}

      <div className="space-y-2" {...laxDensityAttributes("client")}>
        <p id={legendId} className="mb-2 font-label text-xs text-on-surface-variant">
          Sort by
        </p>
        <RadioGroup
          aria-labelledby={legendId}
          value={sort}
          disabled={pending}
          onValueChange={(next) => select({ sort: next === "hammer" ? "" : next })}
        >
          {SORT_OPTIONS.map((opt) => (
            <RadioOption
              key={opt.value}
              value={opt.value}
              id={`archive-sort-${opt.value}`}
              label={opt.label}
            />
          ))}
        </RadioGroup>
      </div>
    </div>
  );
}
