"use client";

import { MarketingChipStrip } from "@/components/marketing/marketing-chip-strip";
import type { CalendarSalesUrlState } from "@/lib/marketing/sales-calendar-params";
import { calendarSalesHrefFromState } from "@/lib/marketing/sales-calendar-params";
import { getSaleDeliveryModeLabel } from "@/lib/sale-type-presentation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@auction/ui/components/dropdown-menu";
import { FilterChip } from "@auction/ui/lax/filter-chip";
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
    state.deliveryMode === "online"
      ? getSaleDeliveryModeLabel("online")
      : state.deliveryMode === "onsite"
        ? getSaleDeliveryModeLabel("onsite")
        : "Auction type";

  const locationLabel =
    state.location === "all"
      ? "Location"
      : state.location === "online"
        ? getSaleDeliveryModeLabel("online")
        : state.location;

  const deliveryApplied = state.deliveryMode === "online" || state.deliveryMode === "onsite";
  const categoryApplied = Boolean(state.categoryId);
  const locationApplied = state.location !== "all";

  return (
    <MarketingChipStrip aria-label="Quick filters">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <FilterChip menu selected={deliveryApplied} className="snap-start">
            {deliveryLabel}
          </FilterChip>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          <DropdownMenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { deliveryMode: "all", page: undefined })}
            >
              All types
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { deliveryMode: "online", page: undefined })}
            >
              {getSaleDeliveryModeLabel("online")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { deliveryMode: "onsite", page: undefined })}
            >
              {getSaleDeliveryModeLabel("onsite")}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <FilterChip menu selected={categoryApplied} className="snap-start">
            {categoryLabel}
          </FilterChip>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-48 max-h-72 overflow-y-auto">
          <DropdownMenuItem asChild>
            <Link
              href={calendarSalesHrefFromState(state, { categoryId: undefined, page: undefined })}
            >
              All categories
            </Link>
          </DropdownMenuItem>
          {categories.map((c) => (
            <DropdownMenuItem key={c.id} asChild>
              <Link href={calendarSalesHrefFromState(state, { categoryId: c.id, page: undefined })}>
                {c.name}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <FilterChip menu selected={locationApplied} className="snap-start">
            {locationLabel}
          </FilterChip>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          <DropdownMenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "all", page: undefined })}>
              All locations
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "online", page: undefined })}>
              {getSaleDeliveryModeLabel("online")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={calendarSalesHrefFromState(state, { location: "london", page: undefined })}>
              London
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </MarketingChipStrip>
  );
}
