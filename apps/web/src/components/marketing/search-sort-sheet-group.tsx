"use client";

import { useSearchCatalogPending } from "@/components/marketing/search-catalog-client";
import { SORT_OPTIONS, type SearchSortValue } from "@/components/marketing/search-sort-select";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { RadioGroup } from "@auction/ui/lax/radio-group";
import { RadioOption } from "@auction/ui/lax/radio-option";
import { usePathname, useSearchParams } from "next/navigation";
import { useId } from "react";

function buildHref(pathname: string, searchParams: URLSearchParams, sort: SearchSortValue): string {
  const next = new URLSearchParams(searchParams.toString());
  next.set("offset", "0");
  if (sort === "endingAsc") next.delete("sort");
  else next.set("sort", sort);
  const qs = next.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

type Props = {
  value: SearchSortValue;
  onSelect?: () => void;
};

/** Radio-style sort picker for the mobile filter sheet. */
export function SearchSortSheetGroup({ value, onSelect }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { pending, navigate } = useSearchCatalogPending();
  const legendId = useId();

  return (
    <div className="space-y-2" {...laxDensityAttributes("client")}>
      <p id={legendId} className="mb-2 font-label text-xs text-on-surface-variant">
        Sort by
      </p>
      <RadioGroup
        aria-labelledby={legendId}
        value={value}
        disabled={pending}
        onValueChange={(next) => {
          navigate(buildHref(pathname, searchParams, next as SearchSortValue));
          onSelect?.();
        }}
      >
        {SORT_OPTIONS.map((opt) => (
          <RadioOption
            key={opt.value}
            value={opt.value}
            id={`search-sort-${opt.value}`}
            label={opt.label}
          />
        ))}
      </RadioGroup>
    </div>
  );
}
