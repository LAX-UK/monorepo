import {
  type CalendarSalesUrlState,
  calendarLocationLabel,
  calendarMonthLabel,
  calendarPriceRangeLabel,
  calendarSalesHrefFromState,
} from "@/lib/marketing/sales-calendar-params";
import { type HowToBid, SALE_HOW_TO_BID_WORDS } from "@auction/domain/sale-words";

/**
 * Kept apart from the address helpers: those are read by the header menu and footer on every page,
 * and these words are only needed on the calendar.
 */
export function calendarDeliveryLabel(mode: HowToBid | "all"): string | null {
  return mode === "all" ? null : SALE_HOW_TO_BID_WORDS.options[mode].label;
}

export type CalendarActiveFilterChip = {
  key: string;
  label: string;
  removeHref: string;
};

/** Removable active filter chips for the sales calendar toolbar strip. */
export function buildCalendarActiveFilterChips(
  state: CalendarSalesUrlState,
  categories: ReadonlyArray<{ id: string; name: string }>,
): CalendarActiveFilterChip[] {
  const chips: CalendarActiveFilterChip[] = [];

  const delivery = calendarDeliveryLabel(state.deliveryMode);
  if (delivery) {
    chips.push({
      key: "delivery",
      label: delivery,
      removeHref: calendarSalesHrefFromState(state, { deliveryMode: "all", page: undefined }),
    });
  }

  const location = calendarLocationLabel(state.location);
  if (location) {
    chips.push({
      key: "location",
      label: location,
      removeHref: calendarSalesHrefFromState(state, { location: "all", page: undefined }),
    });
  }

  if (state.categoryId) {
    const name = categories.find((c) => c.id === state.categoryId)?.name ?? "Department";
    chips.push({
      key: "categoryId",
      label: name,
      removeHref: calendarSalesHrefFromState(state, { categoryId: undefined, page: undefined }),
    });
  }

  if (state.month != null) {
    chips.push({
      key: "month",
      label: calendarMonthLabel(state.month),
      removeHref: calendarSalesHrefFromState(state, { month: undefined, page: undefined }),
    });
  }

  if (state.year != null) {
    chips.push({
      key: "year",
      label: String(state.year),
      removeHref: calendarSalesHrefFromState(state, { year: undefined, page: undefined }),
    });
  }

  const priceLabel = calendarPriceRangeLabel(state);
  if (priceLabel) {
    chips.push({
      key: "price",
      label: priceLabel,
      removeHref: calendarSalesHrefFromState(state, {
        minPrice: undefined,
        maxPrice: undefined,
        page: undefined,
      }),
    });
  }

  return chips;
}
