import type { SaleCardCommon } from "@/components/sections/sales/card/types";
import { atgDisplaySale, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { type SalePill, atgSalePill } from "@/lib/catalog/atg-sale-pill";
import { formatMoney } from "@/lib/format-currency";
import { type SaleListRow, formatSaleItemsLabel, formatSaleLotsLabel } from "@/lib/sale-list-row";
import { saleMarketingLocationLabel } from "@/lib/sale-location-label";
import { getSaleTypePresentation } from "@/lib/sale-type-presentation";
import { salePath } from "@/lib/seo/url";
import type { Lot, Sale } from "@auction/types";
import { toDisplayDate, toOptionalIsoString, toSaleCountdownEndIso } from "@auction/validators";

export type { SaleCardCommon } from "@/components/sections/sales/card/types";

export type SaleCalendarCardVM = {
  id: string;
  href: string;
  title: string;
  coverImageUrl: string | null;
  coverImageAlt: string;
  /** Uppercased date range only, e.g. "9–16 APRIL 2026". */
  dateRangeLabel: string;
  /** Uppercased start time with zone, e.g. "11:00 AM GMT". */
  timeLabel: string;
  /** Combined line for JSON-LD / legacy consumers. */
  dateLabel: string;
  auctionTypeLabel: string;
  status: Sale["status"];
  itemsLabel: string;
  locationLabel: string | null;
  /** ISO timestamp for live sale countdown (sale end). */
  countdownEndIso?: string;
  /** An ATG sale that has started closing: its phase pill, in place of "Live". */
  statusPill?: SalePill;
  categoryLabel?: string;
  resultsSummary?: { hammer?: string; total?: string };
  deliveryMode: Sale["deliveryMode"];
};

function formatTimeLine(start: Date, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(start);
}

function formatDateRangeLine(start: Date, end: Date, locale = "en-GB"): string {
  const startDay = start.getDate();
  const endDay = end.getDate();
  const startMonth = start.getMonth();
  const endMonth = end.getMonth();
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();

  const mon = new Intl.DateTimeFormat(locale, { month: "long" });
  if (startYear === endYear && startMonth === endMonth && startDay === endDay) {
    return `${startDay} ${mon.format(start)} ${startYear}`;
  }
  if (startYear === endYear && startMonth === endMonth) {
    return `${startDay}–${endDay} ${mon.format(start)} ${startYear}`;
  }
  if (startYear === endYear) {
    return `${startDay} ${mon.format(start)} – ${endDay} ${mon.format(end)} ${startYear}`;
  }
  return `${startDay} ${mon.format(start)} ${startYear} – ${endDay} ${mon.format(end)} ${endYear}`;
}

function mapDeliveryToAuctionTypeLabel(mode: Sale["deliveryMode"]): string {
  return getSaleTypePresentation(mode).title;
}

function endedHammerTotal(lots: Lot[]): string | undefined {
  if (lots.length === 0) return undefined;
  const total = lots.reduce((acc, l) => {
    if (l.status !== "ended" || !l.winnerId) return acc;
    const n = Number.parseFloat(l.currentPrice);
    return acc + (Number.isNaN(n) ? 0 : n);
  }, 0);
  if (total <= 0) return undefined;
  return formatMoney(String(total));
}

function deriveCategoryLabel(sale: Sale): string | undefined {
  const candidate = (sale as unknown as { categoryLabel?: string }).categoryLabel;
  return candidate?.trim() || undefined;
}

export function mapSaleToCalendarCardVM(
  row: SaleListRow,
  listLocale = "en-GB",
): SaleCalendarCardVM {
  const { lots, lotCount } = row;
  const sale = atgDisplaySale(row.sale);
  const start = toDisplayDate(sale.startTime);
  const end = toDisplayDate(sale.endTime);
  const dateRangeLabel = formatDateRangeLine(start, end, listLocale).toUpperCase();
  const timeLabel = formatTimeLine(start, listLocale).toUpperCase();
  const dateLabel = `${dateRangeLabel} | ${timeLabel}`;

  const itemsLabel = formatSaleItemsLabel(lotCount);

  const categoryLabel = deriveCategoryLabel(sale);
  const hammer = sale.status === "ended" ? endedHammerTotal(lots) : undefined;
  const resultsSummary = hammer ? { hammer, total: hammer } : undefined;

  const locationLabel = saleMarketingLocationLabel(sale);
  const pill = atgSalePill(atgSalePhase(row.sale));
  // An ATG sale that is closing has no LAX clock: its lots close one by one on LAX Auctions.
  const countdownEndIso = pill ? null : toSaleCountdownEndIso(sale);

  return {
    id: sale.id,
    href: salePath(sale),
    title: sale.title,
    coverImageUrl: sale.coverImages[0] ?? null,
    coverImageAlt: sale.title,
    dateRangeLabel,
    timeLabel,
    dateLabel,
    auctionTypeLabel: mapDeliveryToAuctionTypeLabel(sale.deliveryMode),
    status: sale.status,
    itemsLabel,
    locationLabel,
    deliveryMode: sale.deliveryMode,
    ...(countdownEndIso ? { countdownEndIso } : {}),
    ...(pill ? { statusPill: pill } : {}),
    ...(categoryLabel ? { categoryLabel } : {}),
    ...(resultsSummary ? { resultsSummary } : {}),
  };
}

/** Featured hero card — `calendar.html` trending row. */
export type FeaturedAuctionCardVM = SaleCardCommon & {
  deliveryMode: Sale["deliveryMode"];
  auctionTypeLabel: string;
  /** Uppercase schedule line, e.g. "9–16 APRIL 2026 | 11:00 AM GMT". */
  dateLabel: string;
  locationLabel: string | null;
  itemsLabel: string;
  statusPill?: SalePill;
};

/** Browse row — horizontal list on large screens, stacked mobile-first. */
export type SaleAuctionRowVM = SaleCardCommon & {
  lotsHref: string;
  /** First line: bold segment + remainder, e.g. type "Online Auction " + "| 9–16 April …". */
  scheduleLead: string;
  scheduleRest: string;
  auctionTypeLine: string;
  itemsLabel: string;
  showRegisterButton: boolean;
};

/** Calendar browse grid tile — compact card with items + register parity vs row view. */
export type CalendarGridCardVM = FeaturedAuctionCardVM & {
  lotsHref: string;
  showRegisterButton: boolean;
};

function formatDateRangeHyphenCase(start: Date, end: Date, locale = "en-GB"): string {
  const startDay = start.getDate();
  const endDay = end.getDate();
  const startMonth = start.getMonth();
  const endMonth = end.getMonth();
  const startYear = start.getFullYear();
  const endYear = end.getFullYear();
  const mon = new Intl.DateTimeFormat(locale, { month: "long" });
  if (startYear === endYear && startMonth === endMonth && startDay === endDay) {
    return `${startDay}-${mon.format(start)} ${startYear}`;
  }
  if (startYear === endYear && startMonth === endMonth) {
    return `${startDay}-${endDay} ${mon.format(start)} ${startYear}`;
  }
  if (startYear === endYear) {
    return `${startDay} ${mon.format(start)} – ${endDay} ${mon.format(end)} ${startYear}`;
  }
  return `${startDay} ${mon.format(start)} ${startYear} – ${endDay} ${mon.format(end)} ${endYear}`;
}

function formatTimeLineShort(start: Date, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(start);
}

/** Row schedule: "Online Auction " + "| 9-16 April 2026 | 11 AM BST" style. */
function buildRowScheduleParts(
  sale: Sale,
  _lots: Lot[],
  listLocale = "en-GB",
): { lead: string; rest: string } {
  const start = toDisplayDate(sale.startTime);
  const end = toDisplayDate(sale.endTime);
  const datePart = formatDateRangeHyphenCase(start, end, listLocale);
  const timePart = formatTimeLineShort(start, listLocale);
  const type = mapDeliveryToAuctionTypeLabel(sale.deliveryMode);
  return {
    lead: `${type} `,
    rest: `| ${datePart} | ${timePart}`,
  };
}

export function mapSaleToFeaturedAuctionCardVM(
  row: SaleListRow,
  listLocale = "en-GB",
): FeaturedAuctionCardVM {
  const base = mapSaleToCalendarCardVM(row, listLocale);
  return {
    id: base.id,
    href: base.href,
    title: base.title,
    coverImageUrl: base.coverImageUrl,
    coverImageAlt: base.coverImageAlt,
    auctionTypeLabel: base.auctionTypeLabel,
    dateLabel: base.dateLabel,
    locationLabel: base.locationLabel,
    itemsLabel: base.itemsLabel,
    status: base.status,
    deliveryMode: base.deliveryMode,
    ...(base.countdownEndIso ? { countdownEndIso: base.countdownEndIso } : {}),
    ...(base.statusPill ? { statusPill: base.statusPill } : {}),
  };
}

export function mapSaleToCalendarGridCardVM(
  row: SaleListRow,
  opts: { showRegisterButton: boolean },
  listLocale = "en-GB",
): CalendarGridCardVM {
  const featured = mapSaleToFeaturedAuctionCardVM(row, listLocale);
  return {
    ...featured,
    lotsHref: salePath(row.sale),
    showRegisterButton: opts.showRegisterButton,
  };
}

/** Agenda row for the month/calendar view — date chip + compact schedule line. */
export type SaleAgendaItemVM = {
  id: string;
  href: string;
  title: string;
  status: Sale["status"];
  /** ISO start used to group rows by month and order within a day. */
  startIso: string;
  /** Day-of-month, e.g. "9". */
  dayLabel: string;
  /** Short weekday, e.g. "WED". */
  weekdayLabel: string;
  /** Uppercase start time with zone, e.g. "11:00 AM GMT". */
  timeLabel: string;
  auctionTypeLabel: string;
  itemsLabel: string;
  locationLabel: string | null;
  /** ISO end for the live-sale countdown. */
  countdownEndIso?: string;
  statusPill?: SalePill;
};

export function mapSaleToAgendaItemVM(row: SaleListRow, listLocale = "en-GB"): SaleAgendaItemVM {
  const { lotCount } = row;
  const sale = atgDisplaySale(row.sale);
  const start = toDisplayDate(sale.startTime);
  const pill = atgSalePill(atgSalePhase(row.sale));
  const countdownEndIso = pill ? null : toSaleCountdownEndIso(sale);
  const startIso = toOptionalIsoString(sale.startTime) ?? "";
  return {
    id: sale.id,
    href: salePath(sale),
    title: sale.title,
    status: sale.status,
    startIso,
    dayLabel: String(start.getDate()),
    weekdayLabel: new Intl.DateTimeFormat(listLocale, { weekday: "short" })
      .format(start)
      .toUpperCase(),
    timeLabel: formatTimeLineShort(start, listLocale).toUpperCase(),
    auctionTypeLabel: mapDeliveryToAuctionTypeLabel(sale.deliveryMode),
    itemsLabel: formatSaleLotsLabel(lotCount),
    locationLabel: saleMarketingLocationLabel(sale),
    ...(countdownEndIso ? { countdownEndIso } : {}),
    ...(pill ? { statusPill: pill } : {}),
  };
}

export function mapSaleToAuctionRowVM(
  row: SaleListRow,
  opts: { showRegisterButton: boolean },
  listLocale = "en-GB",
): SaleAuctionRowVM {
  const { lots, lotCount } = row;
  const sale = atgDisplaySale(row.sale);
  const { lead, rest } = buildRowScheduleParts(sale, lots, listLocale);
  const itemsLabel = formatSaleItemsLabel(lotCount);
  const countdownEndIso = atgSalePill(atgSalePhase(row.sale)) ? null : toSaleCountdownEndIso(sale);

  return {
    id: sale.id,
    href: salePath(sale),
    lotsHref: salePath(sale),
    title: sale.title,
    coverImageUrl: sale.coverImages[0] ?? null,
    coverImageAlt: sale.title,
    scheduleLead: lead,
    scheduleRest: rest,
    auctionTypeLine: mapDeliveryToAuctionTypeLabel(sale.deliveryMode).toUpperCase(),
    itemsLabel,
    status: sale.status,
    showRegisterButton: opts.showRegisterButton,
    deliveryMode: sale.deliveryMode,
    ...(countdownEndIso ? { countdownEndIso } : {}),
  };
}
