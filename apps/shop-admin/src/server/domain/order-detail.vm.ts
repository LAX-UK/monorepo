import {
  ADMIN_REFUND_REASONS,
  type AdminOrderDetail,
  type AdminRefundReason,
} from "@auction/shop-contracts";
import {
  type CancellationStockOutcome,
  type RefundLineInput,
  SHOP_FULFILMENT_STATUSES,
  type ShopFulfilmentStatus,
  cancellationStockOutcome,
  cancelledLineIds,
  framingTaskFinished,
  isShopFulfilmentStatus,
  nextFulfilmentStatuses,
  remainingRefundablePence,
} from "@auction/shop-domain";
import {
  type EntityOption,
  type EnumOption,
  type StatusPresentation,
  type TimelineEvent,
  formatGbp,
  formatStaffDate,
  formatStaffDateTime,
  humanizeStatus,
} from "@auction/staff-ui";
import { refundSourceLabel } from "./enum-labels.copy";
import { orderNumber } from "./order-list.vm";
import { presentStatus, staffStatusLabel } from "./staff-status";

/*
 * How an order reads on its page and in the quick-view panel: one status mapping per domain
 * (order, fulfilment, refund, production), the order's timeline, and the choices each form may
 * offer. Pure, so the rules are tested without rendering.
 */

export const presentOrderStatus = presentStatus("order");

export const FULFILMENT_STATUS_LABELS = Object.fromEntries(
  SHOP_FULFILMENT_STATUSES.map((status) => [status, staffStatusLabel("fulfilment", status)]),
) as Record<ShopFulfilmentStatus, string>;

export const presentFulfilmentStatus = presentStatus("fulfilment");
export const presentRefundStatus = presentStatus("refund");
export const presentProductionStatus = presentStatus("production");
export const presentFramingTaskStatus = presentStatus("framingTask");

const FULFILMENT_OPTION_LABELS: Record<string, string> = {
  uk_insured_delivery: "UK insured delivery",
  collect_new_cavendish: "Collect from New Cavendish Street",
  collect_brunswick: "Collect from Brunswick",
  lax_storage: "lax storage",
  international_quotation: "International (quoted)",
};

export function fulfilmentOptionLabel(option: string): string {
  return FULFILMENT_OPTION_LABELS[option] ?? humanizeStatus(option);
}

export const REFUND_REASON_LABELS: Record<AdminRefundReason, string> = {
  customer_request: "Customer asked to return or cancel",
  damaged_in_transit: "Damaged in transit",
  not_as_described: "Not as described",
  duplicate_payment: "Duplicate payment",
  goodwill: "Goodwill gesture",
  other: "Other",
};

export const REFUND_REASON_OPTIONS: EnumOption<AdminRefundReason>[] = ADMIN_REFUND_REASONS.map(
  (reason) => ({ value: reason, label: REFUND_REASON_LABELS[reason] }),
);

type OrderLine = AdminOrderDetail["lines"][number];

/** A line as staff know it: the artwork or product, and the edition. */
export function orderLineLabel(line: OrderLine): string {
  if (line.kind === "framing") return `Framing: ${line.framing?.name ?? "frame"}`;
  const title = line.artworkTitle ?? line.productTitle ?? line.sku ?? "Item";
  return line.editionNumber == null ? title : `${title}, edition ${line.editionNumber}`;
}

/** The refund dialog's choice for the delivery charge; the whole order is "" and an item is its line id. */
export const DELIVERY_REFUND_TARGET = "delivery";

/**
 * The delivery charge: what the buyer paid, and what of it can still be refunded. A refund that
 * is pending or paid counts; a failed one is not money paid. Never more than is left on the order.
 */
export function deliveryRefundState(detail: AdminOrderDetail): {
  paidPence: number;
  leftPence: number;
} {
  const paidPence = detail.deliveryPence ?? 0;
  const refundedPence = detail.refunds
    .filter(
      (refund) =>
        refund.purpose === "delivery" &&
        !refund.reversed &&
        (refund.status === "pending" || refund.status === "succeeded"),
    )
    .reduce((sum, refund) => sum + refund.amountPence, 0);
  return {
    paidPence,
    leftPence: Math.max(
      0,
      Math.min(paidPence - refundedPence, refundableRemainingPence(detail, null)),
    ),
  };
}

/** The lines as picker options: the whole order first, then delivery, then each line with its price. */
export function refundTargetOptions(detail: AdminOrderDetail): EntityOption[] {
  const hasCancelledItems = cancelledLineIds(orderRefundInputs(detail)).size > 0;
  const delivery = deliveryRefundState(detail);
  return [
    {
      id: "",
      label: "Whole order",
      description: `${orderNumber(detail.orderId, detail.reference)} · ${formatGbp(detail.totalPence)}${
        hasCancelledItems ? " · cancelled items excluded" : ""
      }`,
    },
    // Shown only when the order had a delivery charge.
    ...(delivery.paidPence > 0
      ? [
          {
            id: DELIVERY_REFUND_TARGET,
            label: `Delivery (${formatGbp(delivery.paidPence)} paid)`,
            ...(delivery.leftPence === 0
              ? { disabledReason: "Delivery has been refunded in full" }
              : delivery.leftPence < delivery.paidPence
                ? { description: `${formatGbp(delivery.leftPence)} left to refund` }
                : {}),
          },
        ]
      : []),
    ...detail.lines.map((line) => ({
      id: line.orderLineId,
      label: orderLineLabel(line),
      description: formatGbp(line.unitPricePence),
    })),
  ];
}

const REFUND_STATUSES = ["pending", "succeeded", "failed", "cancelled"] as const;

function isRefundStatus(status: string): status is (typeof REFUND_STATUSES)[number] {
  return (REFUND_STATUSES as readonly string[]).includes(status);
}

/** The order's refunds in the shape the refundable-balance rules read; unknown statuses drop out. */
function orderRefundInputs(detail: AdminOrderDetail): RefundLineInput[] {
  return detail.refunds.flatMap((refund) =>
    isRefundStatus(refund.status)
      ? [
          {
            amountPence: refund.amountPence,
            status: refund.status,
            orderLineId: refund.orderLineId,
            ...(isRefundSource(refund.source) ? { source: refund.source } : {}),
          },
        ]
      : [],
  );
}

const REFUND_SOURCES = ["admin", "cancellation", "stripe_dashboard"] as const;

function isRefundSource(source: string): source is (typeof REFUND_SOURCES)[number] {
  return (REFUND_SOURCES as readonly string[]).includes(source);
}

/** What may still be refunded, for the whole order or one line, after earlier refunds. */
export function refundableRemainingPence(detail: AdminOrderDetail, orderLineId: string | null) {
  const line = orderLineId
    ? detail.lines.find((candidate) => candidate.orderLineId === orderLineId)
    : undefined;
  return remainingRefundablePence({
    orderTotalPence: detail.totalPence,
    ...(line ? { lineTotalPence: line.unitPricePence, orderLineId: line.orderLineId } : {}),
    refunds: orderRefundInputs(detail),
    orderLines: detail.lines.map((candidate) => ({
      orderLineId: candidate.orderLineId,
      totalPence: candidate.unitPricePence,
    })),
  });
}

/**
 * What may still be refunded for the dialog's choice: the whole order, the delivery charge, or one
 * item (its line id).
 */
export function refundTargetRemainingPence(detail: AdminOrderDetail, target: string): number {
  return target === DELIVERY_REFUND_TARGET
    ? deliveryRefundState(detail).leftPence
    : refundableRemainingPence(detail, target || null);
}

/**
 * Part of the order, with no item, no Delivery and no Goodwill reason, says nothing about what it
 * is for, so the artist's payout could not be reviewed fairly. Only a whole-order refund of less
 * than what is left is caught.
 */
export function refundPurposeMissing(input: {
  target: string;
  amountPence: number | null;
  reason: AdminRefundReason | null;
  remainingPence: number;
}): boolean {
  return (
    input.target === "" &&
    input.amountPence !== null &&
    input.amountPence >= 1 &&
    input.amountPence < input.remainingPence &&
    input.reason !== "goodwill"
  );
}

/**
 * What cancelling this item after possession would do: the customer is refunded what is left on
 * the line, to their card. Null once the item is cancelled or has nothing left to refund.
 */
export function lineCancellation(
  detail: AdminOrderDetail,
  line: OrderLine,
): {
  refundPence: number;
  framePence: number;
  frameMade: boolean;
  stock: CancellationStockOutcome;
} | null {
  if (detail.status !== "paid" && detail.status !== "partially_refunded") return null;
  const refundPence = refundableRemainingPence(detail, line.orderLineId);
  if (refundPence <= 0) return null;
  const fulfilment = detail.fulfilmentRecord?.status;
  // With no fulfilment record there is no proof the item is still in the gallery.
  const stock =
    fulfilment && isShopFulfilmentStatus(fulfilment)
      ? cancellationStockOutcome(fulfilment)
      : "await_return";
  // The frame sold with the print goes back with it, for what is left of it.
  const withFrame = frameRefundWithPrint(detail, line, refundPence);
  return { refundPence, framePence: withFrame.framePence, frameMade: withFrame.frameMade, stock };
}

const CANCELLATION_STOCK_COPY: Record<CancellationStockOutcome, string> = {
  restock_now: "The print never left the gallery, so it goes back on sale straight away.",
  await_return:
    "The print is with the customer, so a return is opened under Returns. It goes back on sale when you receive it.",
};

/**
 * Whether work on a frame can still be moved forward: the order is paid and the frame has not
 * been refunded (or has no refund waiting). A refunded frame shows its state and offers nothing.
 */
export function framingCanMove(detail: AdminOrderDetail, line: OrderLine): boolean {
  if (detail.status !== "paid" && detail.status !== "partially_refunded") return false;
  const refunded = detail.refunds
    .filter(
      (refund) =>
        refund.orderLineId === line.orderLineId &&
        refund.status !== "failed" &&
        refund.status !== "cancelled",
    )
    .reduce((sum, refund) => sum + refund.amountPence, 0);
  return !(line.unitPricePence > 0 && refunded >= line.unitPricePence);
}

/**
 * What refunding `amountPence` on a print also takes. A print refunded in full takes the frame sold
 * with it, for what is left of the frame, and never more than is left on the whole order: the same
 * cap the server applies. Nothing for any other refund.
 */
export function frameRefundWithPrint(
  detail: AdminOrderDetail,
  printLine: OrderLine,
  amountPence: number,
): { framePence: number; frameMade: boolean } {
  const none = { framePence: 0, frameMade: false };
  if (printLine.kind === "framing" || !printLine.editionId) return none;
  const frame = detail.lines.find(
    (candidate) =>
      candidate.kind === "framing" && candidate.framing?.forLineId === printLine.orderLineId,
  );
  if (!frame) return none;
  if (amountPence < refundableRemainingPence(detail, printLine.orderLineId)) return none;
  const orderLeft = Math.max(0, refundableRemainingPence(detail, null) - amountPence);
  const framePence = Math.min(refundableRemainingPence(detail, frame.orderLineId), orderLeft);
  const status = frame.framing?.task?.status;
  return { framePence, frameMade: status === "framed" || status === "completed" };
}

/** The toast after a refund: the total the customer gets, with the frame named when it was taken. */
export function refundSuccessMessage(amountPence: number, framePence = 0): string {
  return framePence > 0
    ? `Refund of ${formatGbp(amountPence + framePence)} requested: ${formatGbp(amountPence)} for the item and ${formatGbp(framePence)} for its frame`
    : `Refund of ${formatGbp(amountPence)} requested`;
}

/** Where a frame's own refund stands: none, waiting to be sent, or sent. */
export function framingRefundState(
  detail: AdminOrderDetail,
  line: OrderLine,
): "refunded" | "refund_pending" | null {
  if (line.unitPricePence <= 0) return null;
  const own = detail.refunds.filter(
    (refund) =>
      refund.orderLineId === line.orderLineId &&
      refund.status !== "failed" &&
      refund.status !== "cancelled",
  );
  const sum = (rows: typeof own) => rows.reduce((total, refund) => total + refund.amountPence, 0);
  if (sum(own) < line.unitPricePence) return null;
  return sum(own.filter((refund) => refund.status === "succeeded")) >= line.unitPricePence
    ? "refunded"
    : "refund_pending";
}

/** "Tide line, edition 4": the print a frame goes with, so identical frames can be told apart. */
export function framedPrintLabel(detail: AdminOrderDetail, line: OrderLine): string | null {
  if (line.kind !== "framing" || !line.framing) return null;
  const forLineId = line.framing.forLineId;
  const print = detail.lines.find((candidate) => candidate.orderLineId === forLineId);
  return print ? orderLineLabel(print) : null;
}

/** "4 items · 4 frames": prints and products are the items; frames are counted apart. */
export function orderItemCountLabel(detail: AdminOrderDetail): string {
  const frames = detail.lines.filter((line) => line.kind === "framing").length;
  const items = detail.lines.length - frames;
  const part = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return frames > 0
    ? `${part(items, "item", "items")} · ${part(frames, "frame", "frames")}`
    : `${part(items, "item", "items")} on this order`;
}

/** Frames that still have to be finished before the order can be made ready to dispatch. */
export function framesHoldingDispatch(detail: AdminOrderDetail): number {
  if (detail.status !== "paid" && detail.status !== "partially_refunded") return 0;
  return detail.lines.filter(
    (line) =>
      line.kind === "framing" &&
      line.framing?.task &&
      !framingTaskFinished(line.framing.task.status) &&
      framingRefundState(detail, line) === null,
  ).length;
}

/** "Due Mon 30 Nov": when the frame is due, in the staff date style. */
export function framingDueLabel(dueAt: string): string {
  return `Due ${formatStaffDate(dueAt)}`;
}

/** The dialog text for cancelling an item: what the system does, so staff never repeat it. */
export function cancelAfterPossessionDescription(
  refundPence: number,
  stock: CancellationStockOutcome,
  framePence = 0,
  frameMade = false,
): string {
  const refunds =
    framePence > 0
      ? `${formatGbp(refundPence)} for this item and ${formatGbp(framePence)} for its frame, ${formatGbp(
          refundPence + framePence,
        )} in all,`
      : `${formatGbp(refundPence)} for this item`;
  const frameNote =
    framePence > 0
      ? frameMade
        ? " The frame has already been made; it is refunded with the print."
        : " The frame is not made."
      : "";
  return `Use this when the customer cancels an item they already have. This refunds ${refunds} to the customer's card, and holds the artist's payout for it.${frameNote} ${CANCELLATION_STOCK_COPY[stock]} Do not refund the item again.`;
}

type Refund = AdminOrderDetail["refunds"][number];

/** The refund issued when this line was cancelled after possession, if there is one still in force. */
export function lineCancellationRefund(
  detail: AdminOrderDetail,
  orderLineId: string,
): Refund | null {
  return (
    detail.refunds.find(
      (refund) =>
        refund.orderLineId === orderLineId &&
        refund.source === "cancellation" &&
        refund.status !== "cancelled",
    ) ?? null
  );
}

const CANCELLED_LINE_BADGES: Record<string, StatusPresentation> = {
  pending: { label: "Cancelled, refund pending", tone: "warning" },
  succeeded: { label: "Cancelled, refunded", tone: "success" },
  failed: { label: "Cancelled, refund failed", tone: "danger" },
};

/** How a cancelled line reads in the items list, with its refund's state. */
export function cancelledLineBadge(refund: Refund): StatusPresentation {
  return (
    CANCELLED_LINE_BADGES[refund.status] ?? { label: "Cancelled after possession", tone: "neutral" }
  );
}

/** The refund row's note when finance settled it outside LAX: where it is, and who recorded it. */
export function settledOutsideNote(refund: Refund): string | null {
  const settled = refund.settledOutside;
  if (!settled) return null;
  const who = settled.byName ? ` Recorded by ${settled.byName}.` : "";
  return `Reference ${settled.reference}. ${settled.reason}.${who}`.replace(/\.\./g, ".");
}

/** Stripe's refund failure codes, in the words staff read. One table, used wherever one shows. */
const REFUND_FAILURE_MESSAGES: Record<string, string> = {
  charge_already_refunded: "The charge was already refunded in Stripe",
  charge_disputed: "The charge is being disputed, so Stripe cannot refund it",
  insufficient_funds: "There was not enough balance in Stripe to refund it",
  expired_or_canceled_card: "The card has expired or was closed",
  lost_or_stolen_card: "The card was reported lost or stolen",
  declined: "The card issuer declined the refund",
  refund_window_expired: "The refund window has passed",
  charge_for_pending_refund_disputed: "The charge has a dispute open, so the refund was refused",
  unknown: "Stripe could not process the refund",
};

/** A refund's failure as a sentence; an unknown code is kept in brackets so it can be looked up. */
export function refundFailureMessage(reason: string | null | undefined): string {
  const code = reason?.trim();
  if (!code) return REFUND_FAILURE_MESSAGES.unknown ?? "Stripe could not process the refund";
  return REFUND_FAILURE_MESSAGES[code] ?? `Stripe refused the refund (${code})`;
}

/** Refunds that could not be sent to the customer's card and wait for staff. */
export function failedRefunds(detail: AdminOrderDetail): Refund[] {
  return detail.refunds.filter((refund) => refund.status === "failed");
}

/** The Refunds list's second line: what was refunded, why it exists and when. */
export function refundRowContext(
  refund: Refund,
  line: OrderLine | undefined,
  printLabel: string | null = null,
): string {
  const origin = refund.settledOutside ? "Refunded outside lax" : refundSourceLabel(refund.source);
  const subject = line
    ? [orderLineLabel(line), printLabel].filter(Boolean).join(" for ")
    : refund.purpose === "delivery"
      ? "Delivery"
      : refund.purpose === "goodwill"
        ? "Whole order, goodwill"
        : "Whole order";
  return `${subject} · ${origin} · ${formatStaffDateTime(refund.createdAt)}`;
}

/**
 * The note under a failed refund that another refund replaced: which one, when, and what staff
 * wrote. Null for any other refund.
 */
export function replacedByNote(refund: Refund): string | null {
  const replaced = refund.replacedBy;
  if (!replaced) return null;
  const which =
    replaced.amountPence !== null && replaced.createdAt
      ? `Replaced by refund of ${formatGbp(replaced.amountPence)} on ${formatStaffDate(replaced.createdAt)}.`
      : "Replaced by another refund.";
  const who = replaced.byName ? ` Recorded by ${replaced.byName}.` : "";
  return `${which} ${replaced.note ?? ""}${who}`.replace(/\s+/g, " ").trim();
}

/** The later refunds a failed one can be replaced by: pending or paid, and made after it. */
export function replacementRefundOptions(
  detail: AdminOrderDetail,
  failedRefundId: string,
): EntityOption[] {
  const failed = detail.refunds.find((refund) => refund.refundId === failedRefundId);
  if (!failed) return [];
  return detail.refunds
    .filter(
      (refund) =>
        refund.refundId !== failedRefundId &&
        (refund.status === "pending" || refund.status === "succeeded") &&
        Date.parse(refund.createdAt) > Date.parse(failed.createdAt),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((refund) => {
      const line = detail.lines.find((candidate) => candidate.orderLineId === refund.orderLineId);
      const alreadyUsed = detail.refunds.some(
        (other) => other.replacedBy?.refundId === refund.refundId,
      );
      const disabledReason = alreadyUsed
        ? "Already replaced another refund."
        : refund.amountPence < failed.amountPence
          ? `Smaller than the ${formatGbp(failed.amountPence)} refund it would replace.`
          : null;
      return {
        id: refund.refundId,
        label: formatGbp(refund.amountPence),
        ...(disabledReason ? { disabledReason } : {}),
        description: `${formatStaffDate(refund.createdAt)} · ${staffStatusLabel("refund", refund.status)} · ${
          line ? orderLineLabel(line) : refund.purpose === "delivery" ? "Delivery" : "Whole order"
        }`,
      };
    });
}

/** Only orders the customer paid for can be refunded. */
export function canRefundOrder(detail: AdminOrderDetail): boolean {
  return (
    (detail.status === "paid" || detail.status === "partially_refunded") &&
    refundableRemainingPence(detail, null) > 0
  );
}

/** The statuses staff may move this fulfilment to next, as select options; none when final. */
export function fulfilmentNextOptions(status: string): EnumOption<ShopFulfilmentStatus>[] {
  if (!isShopFulfilmentStatus(status)) return [];
  return nextFulfilmentStatuses(status).map((next) => ({
    value: next,
    label: FULFILMENT_STATUS_LABELS[next],
    ...(next === "cancelled" ? { description: "Stops fulfilment; refund separately" } : {}),
  }));
}

/** Lines that can be sent to production: an edition, and no task yet. */
export function productionCandidateLines(detail: AdminOrderDetail): OrderLine[] {
  return detail.lines.filter((line) => line.editionId && !line.production);
}

function money(value: unknown): string | null {
  return typeof value === "number" ? formatGbp(value) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** One audit entry as a sentence. Unknown actions still appear, by their humanised name. */
function describeActivity(entry: AdminOrderDetail["activity"][number]): {
  title: string;
  detail?: string;
  tone: TimelineEvent["tone"];
} {
  const detail = entry.detail ?? {};
  switch (entry.action) {
    case "request_refund": {
      const reason = text(detail.reason);
      const label =
        reason && reason in REFUND_REASON_LABELS
          ? REFUND_REASON_LABELS[reason as AdminRefundReason]
          : null;
      const note = text(detail.note);
      return {
        title: `${detail.purpose === "delivery" ? "Delivery refund" : "Refund"} of ${
          money(detail.amountPence) ?? "an amount"
        } requested`,
        ...(label || note ? { detail: [label, note].filter(Boolean).join(" — ") } : {}),
        tone: "info",
      };
    }
    case "refund_replaced": {
      const note = text(detail.note);
      const replacement = money(detail.replacedByAmountPence);
      const amount = money(detail.amountPence);
      return {
        title: amount
          ? `Refund of ${amount} replaced by another refund${replacement ? ` of ${replacement}` : ""}`
          : "A refund was replaced by another refund",
        ...(note ? { detail: note } : {}),
        tone: "neutral",
      };
    }
    case "refund_reviewed":
      // The API writes the sentence, so the timeline and the audit log can never word it apart.
      return {
        title: text(detail.summary) ?? "Refund reviewed",
        tone: "success",
      };
    case "retry_refund":
      return {
        title: `Refund of ${money(detail.amountPence) ?? "an amount"} sent again`,
        tone: "info",
      };
    case "retry_checkout_cleanup":
      return { title: "Put back in the checkout clean-up", tone: "info" };
    case "update_fulfilment": {
      const status = text(detail.status);
      const tracking = text(detail.trackingNumber);
      return {
        title: status
          ? `Fulfilment moved to ${presentFulfilmentStatus(status).label.toLowerCase()}`
          : "Fulfilment updated",
        ...(tracking
          ? { detail: `Tracking ${text(detail.carrier) ?? ""} ${tracking}`.replace(/\s+/g, " ") }
          : {}),
        tone: "neutral",
      };
    }
    case "record_possession":
      return { title: "Possession recorded", tone: "success" };
    case "create_production_task":
      return { title: "Sent to production", tone: "neutral" };
    case "production.update_task": {
      const status = text(detail.status);
      return {
        title: status
          ? `Production moved to ${presentProductionStatus(status).label.toLowerCase()}`
          : "Production task updated",
        tone: "neutral",
      };
    }
    case "cancel_after_possession":
      return {
        title: "Line cancelled after possession",
        ...(detail.stock === "restocked"
          ? { detail: "The print never left the gallery and is back on sale" }
          : detail.stock === "awaiting_return"
            ? { detail: "The print comes back to the gallery before it is sold again" }
            : {}),
        tone: "warning",
      };
    case "refund_settled_outside": {
      const reference = text(detail.reference);
      const reason = text(detail.reason);
      return {
        title: `Refund of ${money(detail.amountPence) ?? "an amount"} marked as refunded outside lax`,
        ...(reference || reason
          ? {
              detail: [reference ? `Reference ${reference}` : null, reason]
                .filter(Boolean)
                .join(" — "),
            }
          : {}),
        tone: "success",
      };
    }
    case "return_in_transit":
      return { title: "Return marked in transit", tone: "info" };
    case "return_received": {
      const back = text(detail.disposition) === "back_on_sale";
      return {
        title: back ? "Return received and put back on sale" : "Return received and withdrawn",
        ...(back ? {} : { detail: "Damaged" }),
        tone: back ? "success" : "neutral",
      };
    }
    case "edition_back_on_sale":
      return { title: "Print back on sale", tone: "success" };
    default:
      return { title: humanizeStatus(entry.action), tone: "neutral" };
  }
}

/**
 * The order's history, newest first: what staff did (from the audit log) plus the moments the
 * system records on the order itself (placed, paid).
 */
export function buildOrderTimeline(detail: AdminOrderDetail): TimelineEvent[] {
  const events: TimelineEvent[] = detail.activity.map((entry) => {
    const described = describeActivity(entry);
    return {
      id: entry.auditId,
      title: described.title,
      at: entry.createdAt,
      actor: entry.actorName ?? "Staff",
      ...(described.detail ? { detail: described.detail } : {}),
      ...(described.tone ? { tone: described.tone } : {}),
    };
  });
  if (detail.paidAt) {
    events.push({
      id: "paid",
      title: `Paid ${formatGbp(detail.totalPence)}`,
      at: detail.paidAt,
      actor: "Stripe",
      tone: "success",
    });
  }
  events.push({
    id: "created",
    title: "Order placed",
    at: detail.createdAt,
    actor: detail.buyerName ?? detail.buyerEmail ?? "Customer",
  });
  return events.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The notice above Items while an artist's payout waits for finance to review a refund on this
 * order, with a link to each payout's review. People who cannot review are told where it happens.
 */
export function refundReviewNotice(
  detail: Pick<AdminOrderDetail, "payoutsToReview">,
  options: { canReview: boolean },
): { title: string; actions: { payoutId: string; label: string; href: string }[] } | null {
  const payouts = detail.payoutsToReview ?? [];
  if (payouts.length === 0) return null;
  const many = payouts.length > 1;
  const sentence = many
    ? "The artists' payouts are on hold until the refunds are reviewed."
    : "The artist's payout is on hold until the refund is reviewed.";
  const where = many ? "Finance reviews them in Payouts." : "Finance reviews it in Payouts.";
  return {
    title: options.canReview ? sentence : `${sentence} ${where}`,
    actions: options.canReview
      ? payouts.map((payout) => ({
          payoutId: payout.payoutId,
          label: many ? `Review refund for ${payout.payeeName}` : "Review refund",
          href: `/payouts?view=refund_review&payout=${encodeURIComponent(payout.payoutId)}&review=1`,
        }))
      : [],
  };
}
