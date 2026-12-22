import type {
  HomeTodayCollectionRow,
  HomeTodayDisputeRow,
  HomeTodaySaleRow,
} from "@auction/persistence/interfaces";
import { adminRoutes } from "@auction/types";
import type { HomeTodayEventDto } from "@auction/validators";

const detailOf = (...parts: (string | null | undefined)[]) => {
  const text = parts.filter((p): p is string => Boolean(p)).join(" · ");
  return text === "" ? {} : { detail: text };
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const inSpan = (at: Date, span: { start: Date; end: Date }) =>
  at.getTime() >= span.start.getTime() && at.getTime() < span.end.getTime();

/**
 * Sales: a sale opening, its first lot closing and the sale closing, each only when it falls in
 * today's London span. The sale's own live dot rides on the opening and the first lot closing.
 * Telephone bidding is one event per sale, at the moment bidding starts to matter today.
 */
export function saleEvents(
  rows: readonly HomeTodaySaleRow[],
  span: { start: Date; end: Date },
  department: (slug: string | null) => string | null,
  now: Date = new Date(),
): HomeTodayEventDto[] {
  const pastFlag = (at: Date) => (at.getTime() < now.getTime() ? { past: true as const } : {});
  const events: HomeTodayEventDto[] = [];
  for (const sale of rows) {
    const dept = department(sale.department);
    const href = adminRoutes.sale.detail(sale.saleId);
    if (inSpan(sale.startTime, span)) {
      events.push({
        id: `sale-opens:${sale.saleId}`,
        at: sale.startTime.toISOString(),
        title: `${sale.title} opens`,
        ...detailOf(dept),
        kind: "sale",
        ...(sale.live ? { live: true } : {}),
        ...pastFlag(sale.startTime),
        href,
        type: "sale_opens",
      });
    }
    if (sale.firstLotClosesAt) {
      events.push({
        id: `first-lot-closes:${sale.saleId}`,
        at: sale.firstLotClosesAt.toISOString(),
        title: `${sale.title}: first lot closes`,
        ...detailOf(dept),
        kind: "sale",
        ...(sale.live ? { live: true } : {}),
        ...pastFlag(sale.firstLotClosesAt),
        href,
        type: "first_lot_closes",
      });
    }
    if (inSpan(sale.endTime, span)) {
      events.push({
        id: `sale-closes:${sale.saleId}`,
        at: sale.endTime.toISOString(),
        title: `${sale.title} closes`,
        ...detailOf(dept),
        kind: "sale",
        ...pastFlag(sale.endTime),
        href,
        type: "sale_closes",
      });
    }
    if (sale.telephoneBookings > 0) {
      const at = sale.firstLotClosesAt ?? (inSpan(sale.startTime, span) ? sale.startTime : null);
      if (at) {
        events.push({
          id: `telephone:${sale.saleId}`,
          at: at.toISOString(),
          title: `${plural(sale.telephoneBookings, "telephone line", "telephone lines")} booked`,
          ...detailOf(sale.title),
          kind: "other",
          ...pastFlag(at),
          href: adminRoutes.sale.telephoneBookings(sale.saleId),
          type: "telephone_bidding",
        });
      }
    }
  }
  return events;
}

export function collectionEvents(
  rows: readonly HomeTodayCollectionRow[],
  now: Date = new Date(),
): HomeTodayEventDto[] {
  return rows.map((row) => ({
    id: `collections:${row.venueId}:${row.slotStart.toISOString()}`,
    at: row.slotStart.toISOString(),
    title: plural(row.bookings, "collection", "collections"),
    ...detailOf(row.venueName),
    kind: "other" as const,
    ...(row.slotStart.getTime() < now.getTime() ? { past: true as const } : {}),
    href: "/admin/collections",
    type: "collections" as const,
  }));
}

/** A card network's respond-by time is a legal deadline: the only kind the timeline draws red. */
export function disputeEvents(
  rows: readonly HomeTodayDisputeRow[],
  now: Date = new Date(),
): HomeTodayEventDto[] {
  return rows.map((row) => ({
    id: `dispute-due:${row.id}`,
    at: row.dueBy.toISOString(),
    title: "Dispute reply due",
    kind: "legal" as const,
    ...(row.dueBy.getTime() < now.getTime() ? { past: true as const } : {}),
    href: adminRoutes.disputes.case(row.id),
    type: "dispute_due" as const,
  }));
}

/**
 * A data request's legal due date is a calendar date, so it falls due at the end of that London
 * day: it stays ahead of the others all day and turns muted only once the day is over.
 */
export function dataRequestEvents(
  rows: readonly { reference: string }[],
  span: { end: Date },
): HomeTodayEventDto[] {
  const at = new Date(span.end.getTime() - 60_000).toISOString();
  return rows.map((row) => ({
    id: `data-request-due:${row.reference}`,
    at,
    title: `Data request ${row.reference} due`,
    detail: "Legal due date",
    kind: "legal" as const,
    href: `/admin/compliance/data-requests/${encodeURIComponent(row.reference)}`,
    type: "data_request_due" as const,
  }));
}

/** Earliest first; events at the same moment keep a stable order by id. */
export function sortEvents(events: readonly HomeTodayEventDto[]): HomeTodayEventDto[] {
  return [...events].sort((a, b) => {
    const t = Date.parse(a.at) - Date.parse(b.at);
    return t !== 0 ? t : a.id.localeCompare(b.id);
  });
}
