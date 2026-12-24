"use client";

import { MarketingChipStrip } from "@/components/marketing/marketing-chip-strip";
import type { CalendarSalesUrlState } from "@/lib/marketing/sales-calendar-params";
import { calendarSalesHrefFromState } from "@/lib/marketing/sales-calendar-params";
import { getSaleDeliveryModeLabel } from "@/lib/sale-type-presentation";
import { HOW_TO_BID_OPTIONS, SALE_HOW_TO_BID_WORDS } from "@auction/domain/sale-words";
import { FilterChip } from "@auction/ui/lax/filter-chip";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@auction/ui/lax/menu";
import Link from "next/link";

type Category = { id: string; name: string };

type Props = {
  state: CalendarSalesUrlState;
  categories: Category[];
};

/** Desktop quick filters for delivery, category, and location (toolbar strip). */
export function SalesFilterChips({ state, categories }: Props) {
  const categoryLabel = state.categoryId
    ? (categories.find((c) => c.id === state.categoryId)?.name ?? "Category")
    : "Category";

  const deliveryLabel =
    state.deliveryMode === "all"
      ? SALE_HOW_TO_BID_WORDS.title
      : SALE_HOW_TO_BID_WORDS.options[state.deliveryMode].label;

  const locationLabel =
    state.location === "all"
      ? "Location"
      : state.location === "online"
        ? getSaleDeliveryModeLabel("online")
        : state.location;

  const deliveryApplied = state.deliveryMode !== "all";
  const categoryApplied = Boolean(state.categoryId);
  const locationApplied = state.location !== "all";

  return (
    <MarketingChipStrip aria-label="Quick filters">
      <Menu>
        <MenuTrigger asChild>
          <FilterChip menu selected={deliveryApplied} className="snap-start">
            {deliveryLabel}
          </FilterChip>
        </MenuTrigger>
        <MenuContent align="start" className="min-w-44">
          <MenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { deliveryMode: "all", page: undefined })}
            >
              All types
            </Link>
          </MenuItem>
          {HOW_TO_BID_OPTIONS.map((way) => {
            const { label, note } = SALE_HOW_TO_BID_WORDS.options[way];
            return (
              <MenuItem key={way} asChild>
                <Link
                  href={calendarSalesHrefFromState(state, { deliveryMode: way, page: undefined })}
                  className="flex-col items-start gap-0"
                >
                  <span>{label}</span>
                  {note ? (
                    <span className="font-body text-xs text-on-surface-variant">{note}</span>
                  ) : null}
                </Link>
              </MenuItem>
            );
          })}
        </MenuContent>
      </Menu>

      <Menu>
        <MenuTrigger asChild>
          <FilterChip menu selected={categoryApplied} className="snap-start">
            {categoryLabel}
          </FilterChip>
        </MenuTrigger>
        <MenuContent align="start" className="min-w-48 max-h-72 overflow-y-auto">
          <MenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { categoryId: undefined, page: undefined })}
            >
              All categories
            </Link>
          </MenuItem>
          {categories.map((c) => (
            <MenuItem key={c.id} asChild>
              <Link href={calendarSalesHrefFromState(state, { categoryId: c.id, page: undefined })}>
                {c.name}
              </Link>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>

      <Menu>
        <MenuTrigger asChild>
          <FilterChip menu selected={locationApplied} className="snap-start">
            {locationLabel}
          </FilterChip>
        </MenuTrigger>
        <MenuContent align="start" className="min-w-44">
          <MenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "all", page: undefined })}>
              All locations
            </Link>
          </MenuItem>
          <MenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "online", page: undefined })}>
              {getSaleDeliveryModeLabel("online")}
            </Link>
          </MenuItem>
          <MenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "london", page: undefined })}>
              London
            </Link>
          </MenuItem>
        </MenuContent>
      </Menu>
    </MarketingChipStrip>
  );
}
