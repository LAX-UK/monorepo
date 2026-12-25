import type { CalendarSale } from "@/components/sections/saleroom/sale-visit-actions";
import { lotSizeLabel } from "@/lib/lot-page/lot-size-label";
import { buildRequestViewingMailto } from "@/lib/onsite/request-viewing-mailto";
import { dayKey, formatDayMonth, formatTime, formatWeekday, formatWhen } from "@auction/datetime";
import type { Lot, Sale } from "@auction/types";
import {
  formatPostalAddressLines,
  isSaleroomDeliveryMode,
  resolveOnsiteMapUrl,
} from "@auction/validators";

export type LotDetailFact = {
  label: string;
  text: string;
  /** Links inside the row ("Read the condition report", a document). */
  links?: { label: string; href: string }[];
};

export type LotDetailsView = {
  /** The cataloguer's note, as paragraphs. */
  about: string[];
  facts: LotDetailFact[];
  /** Viewing and saleroom card; absent unless the sale has a venue and has not ended. */
  viewing?: LotViewingView;
};

export type LotViewingView = {
  /** Only what the calendar file needs; the client never receives the whole sale. */
  sale: CalendarSale;
  lotTitle: string;
  /** "Viewing Mon 9 – Wed 11 Dec, 10:00–19:00. Sale Thu 12 Dec, 14:00 GMT." */
  scheduleLine: string;
  /** The venue as one line, for the calendar location and the card. */
  locationLine: string;
  /** The sale's own map link, else a maps search for the venue; absent when neither can be made. */
  directionsHref: string | null;
  requestViewingHref: string;
};

type DetailsLot = Pick<Lot, "description" | "marketingDetails"> & {
  documents?: readonly { label: string; href: string }[];
};

type FactBuilder = (lot: DetailsLot) => LotDetailFact | null;

function nonEmpty(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

const provenance: FactBuilder = ({ marketingDetails }) => {
  const entries = (marketingDetails.provenance ?? [])
    .map((entry) => {
      const note = nonEmpty(entry.note);
      if (!note) return null;
      const period = nonEmpty(entry.period);
      return period ? `${period}: ${note}` : note;
    })
    .filter((line): line is string => line !== null);
  return entries.length > 0 ? { label: "Provenance", text: entries.join("; ") } : null;
};

const exhibited: FactBuilder = ({ marketingDetails }) => {
  const entries = (marketingDetails.exhibitions ?? [])
    .map((entry) => {
      const venue = nonEmpty(entry.venue);
      if (!venue) return null;
      const year = nonEmpty(entry.year);
      return year ? `${venue}, ${year}` : venue;
    })
    .filter((line): line is string => line !== null);
  return entries.length > 0 ? { label: "Exhibited", text: entries.join("; ") } : null;
};

const condition: FactBuilder = ({ marketingDetails }) => {
  const report = marketingDetails.conditionReport;
  const summary = nonEmpty(report?.summary);
  const href = nonEmpty(report?.downloadUrl);
  if (!summary && !href) return null;
  return {
    label: "Condition",
    text: summary ?? "A condition report is available.",
    ...(href ? { links: [{ label: "Read the condition report", href }] } : {}),
  };
};

const documents: FactBuilder = ({ documents: files }) =>
  files && files.length > 0
    ? { label: "Documents", text: "Available to read before you bid.", links: [...files] }
    : null;

/** One row per detail, in reading order; a lot with nothing to say for a row simply skips it. */
const FACT_BUILDERS: readonly FactBuilder[] = [provenance, exhibited, condition, documents];

function paragraphs(text: string | null): string[] {
  return (text ?? "")
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** The "About this work" text and the catalogue facts under it. */
export function buildLotDetails(lot: DetailsLot): LotDetailsView {
  return {
    about: paragraphs(nonEmpty(lot.description)),
    facts: FACT_BUILDERS.flatMap((build) => {
      const fact = build(lot);
      return fact ? [fact] : [];
    }),
  };
}

/** "Oil on canvas · 90 × 120 cm": the catalogue line under the title; empty parts are left out. */
export function lotFactsLine(lot: Pick<Lot, "medium" | "dimensions">): string | null {
  const parts = [nonEmpty(lot.medium), lotSizeLabel(lot.dimensions)].filter(
    (part): part is string => part !== null && part !== undefined,
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Mon 9 – Wed 11 Dec, 10:00–19:00": the preview window in the sale's zone. */
function formatViewingRange(start: Date, end: Date, zone: string, now: Date): string {
  const times = `${formatTime(start, zone)}–${formatTime(end, zone)}`;
  const startDay = dayKey(start, zone);
  const endDay = dayKey(end, zone);
  const endLabel = `${formatWeekday(end, zone)} ${formatDayMonth(end, zone, now)}`;
  if (startDay === endDay) return `${endLabel}, ${times}`;
  const startLabel =
    startDay.slice(0, 7) === endDay.slice(0, 7)
      ? `${formatWeekday(start, zone)} ${formatDayMonth(start, zone, now).split(" ")[0]}`
      : `${formatWeekday(start, zone)} ${formatDayMonth(start, zone, now)}`;
  return `${startLabel} – ${endLabel}, ${times}`;
}

function scheduleLine(sale: Sale, now: Date): string {
  const saleStart = new Date(sale.startTime);
  const saleLine = `Sale ${formatWhen(saleStart, sale.timeZone, now)}.`;
  const previewStart = sale.previewStartTime ? new Date(sale.previewStartTime) : null;
  if (!previewStart || Number.isNaN(previewStart.getTime()) || previewStart >= saleStart) {
    return saleLine;
  }
  return `Viewing ${formatViewingRange(previewStart, saleStart, sale.timeZone, now)}. ${saleLine}`;
}

/**
 * The "Viewing and the saleroom" card's data. Only in-room and hybrid sales with a venue get one,
 * and only until the sale ends; otherwise `null` and the lot page leaves the card out.
 */
export function buildLotViewing(
  sale: Sale,
  lotTitle: string,
  now: Date = new Date(),
): LotViewingView | null {
  if (!isSaleroomDeliveryMode(sale.deliveryMode)) return null;
  if (sale.status === "ended" || sale.status === "cancelled") return null;
  if (new Date(sale.endTime).getTime() <= now.getTime()) return null;

  const venueLines = [nonEmpty(sale.locationName), ...formatPostalAddressLines(sale)].filter(
    (line): line is string => line !== null && line !== undefined,
  );
  if (venueLines.length === 0) return null;

  return {
    sale: {
      id: sale.id,
      title: sale.title,
      startTime: sale.startTime,
      endTime: sale.endTime,
    },
    lotTitle,
    scheduleLine: scheduleLine(sale, now),
    locationLine: venueLines.join(", "),
    directionsHref: resolveOnsiteMapUrl(sale),
    requestViewingHref: buildRequestViewingMailto({ sale, lotTitle }),
  };
}
