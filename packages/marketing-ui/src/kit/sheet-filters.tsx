"use client";

import { Count } from "@auction/ui/lax/count-badge";
import { FilterChip, FilterChipLink, RemovableFilterChip } from "@auction/ui/lax/filter-chip";
import { useState } from "react";
import { MarketingFilterSheet } from "../marketing-filter-sheet.js";
import { MarketingFilterTrigger } from "../marketing-filter-trigger.js";
import { KitSection, KitState, openToSee } from "./kit-frame.js";

const noop = () => undefined;

function ToggleChips() {
  const [on, setOn] = useState("framed");
  return (
    <div className="flex flex-wrap gap-2">
      {["all", "framed", "unframed"].map((value) => (
        <FilterChip key={value} selected={on === value} onClick={() => setOn(value)}>
          {value === "all" ? "All prints" : value === "framed" ? "Framed" : "Unframed"}
        </FilterChip>
      ))}
    </div>
  );
}

function SheetDemo({ withFilters }: { withFilters: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <MarketingFilterSheet
      open={open}
      onOpenChange={setOpen}
      trigger={<MarketingFilterTrigger activeCount={withFilters ? 2 : 0} />}
      onApply={() => setOpen(false)}
      onReset={noop}
      applyLabel={withFilters ? "Show results (14)" : "Show results"}
    >
      <p className="text-sm">Filter options go here.</p>
    </MarketingFilterSheet>
  );
}

export function SheetFilters() {
  return (
    <KitSection
      id="client-kit-filters"
      title="FilterChips and filter sheet"
      description="One pill for filters wherever they sit: a toggle, a menu trigger, a link that navigates, an applied filter with its remove control. On a phone the same filters open in a bottom sheet."
    >
      <KitState label="Default and selected">
        <ToggleChips />
      </KitState>
      <KitState label="Unavailable (no results)">
        <FilterChip unavailable>Sculpture</FilterChip>
      </KitState>
      <KitState label="Pending">
        <FilterChip pending selected>
          Framed
        </FilterChip>
      </KitState>
      <KitState label="Menu trigger">
        <FilterChip menu>Sort: newest</FilterChip>
      </KitState>
      <KitState label="Link chips">
        <div className="flex flex-wrap gap-2">
          <FilterChipLink href="#a" selected>
            Landscape
          </FilterChipLink>
          <FilterChipLink href="#b">Portrait</FilterChipLink>
          <FilterChipLink href="#c" unavailable>
            Square
          </FilterChipLink>
        </div>
      </KitState>
      <KitState label="Applied filters">
        <div className="flex flex-wrap gap-2">
          <RemovableFilterChip label="Framed" onRemove={noop} />
          <RemovableFilterChip label="Under £100" onRemove={noop} />
        </div>
      </KitState>
      <KitState label="Row layout (in a sheet)">
        <div className="flex max-w-sm flex-col gap-2">
          <FilterChip layout="row" selected>
            Framed
          </FilterChip>
          <FilterChip layout="row">Unframed</FilterChip>
        </div>
      </KitState>
      <KitState label="Count">
        <Count value={2} tone="attention" label="active filters" />
      </KitState>
      <KitState label={openToSee("Filter sheet, filters on")}>
        <SheetDemo withFilters />
      </KitState>
      <KitState label={openToSee("Filter sheet, none on")}>
        <SheetDemo withFilters={false} />
      </KitState>
    </KitSection>
  );
}
