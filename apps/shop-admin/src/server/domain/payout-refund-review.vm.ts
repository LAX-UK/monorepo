import {
  type AdminPayoutRefundReview,
  REFUND_RECOVER_ABOVE_PENCE,
  REFUND_REVIEW_NOTE_MAX_LENGTH,
  REFUND_REVIEW_NOTE_REQUIRED_MESSAGE,
  type RefundReviewBody,
  refundReviewItemPartMessage,
  refundReviewSplitMessage,
} from "@auction/shop-contracts";
import { formatStaffDate, formatStaffMoney } from "@auction/staff-ui";
import { REFUND_REASON_LABELS } from "./order-detail.vm";

/*
 * How finance reviews a refund on an artist's payout, as the dialog shows it
 * (docs/design/shop-partial-refund-review.md, 9.4). Pure, so every rule and word is tested without
 * rendering. The server checks the same rules again; this only says them first.
 */

export type ReviewAdjustment = AdminPayoutRefundReview["adjustments"][number];

/** One refund's three parts, in pence, as typed; null while a field is empty or unreadable. */
export type SplitDraft = {
  artistPence: number | null;
  deliveryPence: number | null;
  goodwillPence: number | null;
};

export type SplitField = keyof SplitDraft;

export type ReviewDraft = {
  /** By adjustment id. */
  splits: Record<string, SplitDraft>;
  note: string;
};

export const SPLIT_FIELDS: readonly { field: SplitField; label: string }[] = [
  { field: "artistPence", label: "Item, off the artist's payout" },
  { field: "deliveryPence", label: "Delivery, paid by LAX" },
  { field: "goodwillPence", label: "Goodwill, paid by LAX" },
];

/** The refunds this review confirms: the ones waiting for it. */
export function refundsToReview(review: AdminPayoutRefundReview): ReviewAdjustment[] {
  return review.adjustments.filter((adjustment) => adjustment.status === "to_review");
}

/** Refunds on the payout that are still on their way or failed: they keep it held after this review. */
export function refundsStillOpen(
  review: Pick<AdminPayoutRefundReview, "adjustments">,
): ReviewAdjustment[] {
  return review.adjustments.filter(
    (adjustment) =>
      adjustment.status === "waiting_for_refund" || adjustment.status === "refund_failed",
  );
}

/** Refunds already confirmed, newest last, for the read-only view. */
export function refundsReviewed(review: AdminPayoutRefundReview): ReviewAdjustment[] {
  return review.adjustments.filter(
    (adjustment) => adjustment.status === "reviewed" || adjustment.status === "applied",
  );
}

/** The split the rules proposed, or three empty fields when the refund's purpose was never stated. */
export function defaultDraft(adjustment: ReviewAdjustment): SplitDraft {
  const proposed = adjustment.defaultSplit;
  return proposed
    ? { ...proposed }
    : { artistPence: null, deliveryPence: null, goodwillPence: null };
}

export function initialDraft(review: AdminPayoutRefundReview): ReviewDraft {
  return {
    splits: Object.fromEntries(
      refundsToReview(review).map((adjustment) => [
        adjustment.adjustmentId,
        defaultDraft(adjustment),
      ]),
    ),
    note: "",
  };
}

/**
 * The draft after the figures were fetched again (the server said they moved): what was typed stays
 * where it still applies, and only the proposals and versions refresh. A refund keeps its typed
 * parts when it is still waiting and the amount it covers is the same; a part left at the old
 * proposal follows the new one, and a refund that was reviewed meanwhile drops out.
 */
export function carryDraft(
  previous: AdminPayoutRefundReview,
  next: AdminPayoutRefundReview,
  draft: ReviewDraft,
): ReviewDraft {
  const fresh = initialDraft(next);
  const splits: Record<string, SplitDraft> = {};
  for (const adjustment of refundsToReview(next)) {
    const id = adjustment.adjustmentId;
    const before = previous.adjustments.find((candidate) => candidate.adjustmentId === id);
    const typed = draft.splits[id];
    const keep =
      typed !== undefined &&
      before?.status === "to_review" &&
      before.sharePence === adjustment.sharePence &&
      splitEdited(before, typed);
    splits[id] = keep ? typed : (fresh.splits[id] as SplitDraft);
  }
  return { splits, note: draft.note };
}

/** The figures differ from what was proposed (an empty not-stated refund counts as untouched). */
function splitEdited(adjustment: ReviewAdjustment, draft: SplitDraft): boolean {
  return !sameSplit(draft, defaultDraft(adjustment));
}

/** The summary is for two or more problems; a single one is shown on its field alone. */
export function showsErrorSummary(lines: readonly { fieldId: string }[]): boolean {
  return lines.length >= 2;
}

function sameSplit(draft: SplitDraft, other: SplitDraft): boolean {
  return (
    draft.artistPence === other.artistPence &&
    draft.deliveryPence === other.deliveryPence &&
    draft.goodwillPence === other.goodwillPence
  );
}

/** The refund has a proposed split and the figures differ from it. */
export function splitChanged(adjustment: ReviewAdjustment, draft: SplitDraft): boolean {
  return adjustment.defaultSplit !== null && !sameSplit(draft, defaultDraft(adjustment));
}

/** Any figure differs from the proposal: a reason is needed. */
export function draftChanged(review: AdminPayoutRefundReview, draft: ReviewDraft): boolean {
  return refundsToReview(review).some((adjustment) => {
    const split = draft.splits[adjustment.adjustmentId];
    return split ? splitChanged(adjustment, split) : false;
  });
}

/** The three parts added up; null while any is empty. */
export function splitTotal(draft: SplitDraft): number | null {
  const { artistPence, deliveryPence, goodwillPence } = draft;
  if (artistPence === null || deliveryPence === null || goodwillPence === null) return null;
  return artistPence + deliveryPence + goodwillPence;
}

/** "Adds up to £60.00 of £60.00", and whether it does. */
export function addsUpLine(
  adjustment: ReviewAdjustment,
  draft: SplitDraft,
): { text: string; matches: boolean } {
  const total =
    splitTotal(draft) ??
    (draft.artistPence ?? 0) + (draft.deliveryPence ?? 0) + (draft.goodwillPence ?? 0);
  return {
    text: `Adds up to ${formatStaffMoney(total)} of ${formatStaffMoney(adjustment.sharePence)}`,
    matches: splitTotal(draft) === adjustment.sharePence,
  };
}

/** What this payout's artist share of the refunds came to, across every refund in the draft. */
export function artistPartTotal(review: AdminPayoutRefundReview, draft: ReviewDraft): number {
  return refundsToReview(review).reduce(
    (sum, adjustment) => sum + (draft.splits[adjustment.adjustmentId]?.artistPence ?? 0),
    0,
  );
}

export type ReviewErrors = {
  /** By adjustment id: the three parts do not add up to the refund. */
  split: Record<string, string>;
  /** By adjustment id: the item part is more than what is left of the sale price. */
  item: Record<string, string>;
  note: string | null;
};

/** The id of the field an error belongs to, for the summary's links and the inline errors. */
export function splitFieldId(adjustmentId: string, field: SplitField): string {
  return `refund-${adjustmentId}-${field}`;
}
export function splitBlockId(adjustmentId: string): string {
  return `refund-${adjustmentId}`;
}
export const NOTE_FIELD_ID = "refund-review-note";

/**
 * Every error the review has now, in the words of the contract. The item part is checked across
 * every refund together, as the server does: the first refund whose part takes the total past what
 * is left of the sale price carries the message.
 */
export function validateReview(review: AdminPayoutRefundReview, draft: ReviewDraft): ReviewErrors {
  const errors: ReviewErrors = { split: {}, item: {}, note: null };
  let running = 0;
  for (const adjustment of refundsToReview(review)) {
    const split = draft.splits[adjustment.adjustmentId] ?? defaultDraft(adjustment);
    if (splitTotal(split) !== adjustment.sharePence) {
      errors.split[adjustment.adjustmentId] = refundReviewSplitMessage(
        formatStaffMoney(adjustment.sharePence),
      );
    }
    running += split.artistPence ?? 0;
    if (running > review.artistRoomPence && !errors.item[adjustment.adjustmentId]) {
      errors.item[adjustment.adjustmentId] = refundReviewItemPartMessage(
        formatStaffMoney(review.artistRoomPence),
      );
    }
  }
  if (draftChanged(review, draft) && draft.note.trim().length === 0) {
    errors.note = REFUND_REVIEW_NOTE_REQUIRED_MESSAGE;
  }
  return errors;
}

export function hasErrors(errors: ReviewErrors): boolean {
  return (
    Object.keys(errors.split).length > 0 ||
    Object.keys(errors.item).length > 0 ||
    errors.note !== null
  );
}

/** The error summary's lines, in the order the fields appear. */
export function errorSummary(
  review: AdminPayoutRefundReview,
  errors: ReviewErrors,
): { fieldId: string; message: string }[] {
  const lines: { fieldId: string; message: string }[] = [];
  for (const adjustment of refundsToReview(review)) {
    const id = adjustment.adjustmentId;
    if (errors.split[id])
      lines.push({ fieldId: splitFieldId(id, "artistPence"), message: errors.split[id] });
    if (errors.item[id])
      lines.push({ fieldId: splitFieldId(id, "artistPence"), message: errors.item[id] });
  }
  if (errors.note) lines.push({ fieldId: NOTE_FIELD_ID, message: errors.note });
  return lines;
}

/**
 * A refund whose purpose was never stated has no split to confirm until finance makes one: the
 * confirm button waits until every such refund adds up.
 */
export function waitsForSplit(review: AdminPayoutRefundReview, draft: ReviewDraft): boolean {
  return refundsToReview(review).some(
    (adjustment) =>
      adjustment.defaultSplit === null &&
      splitTotal(draft.splits[adjustment.adjustmentId] ?? defaultDraft(adjustment)) !==
        adjustment.sharePence,
  );
}

export const NOT_STATED_HINT =
  "This refund was made outside LAX Admin, so what it was for wasn't recorded. Check the reason in Stripe, then split it.";

/** What a refund is for, in words. */
export function purposeLabel(purpose: string): string {
  switch (purpose) {
    case "item":
      return "Item";
    case "frame":
      return "Frame";
    case "delivery":
      return "Delivery";
    case "goodwill":
      return "Goodwill";
    case "whole_order":
      return "Whole order";
    default:
      return "Not stated";
  }
}

/** "Damaged in transit", or null when no reason was kept. */
export function reasonLabel(reason: string | null): string | null {
  if (!reason) return null;
  return (REFUND_REASON_LABELS as Record<string, string>)[reason] ?? null;
}

/** "Refund of £60.00 · Damaged in transit · refunded Mon 14 Dec", with the share when it is a part. */
export function refundHeading(adjustment: ReviewAdjustment): string {
  const parts = [
    `Refund of ${formatStaffMoney(adjustment.refundPence)}`,
    reasonLabel(adjustment.reason) ?? purposeLabel(adjustment.purpose),
    `refunded ${formatStaffDate(adjustment.refundedAt)}`,
  ];
  return parts.join(" · ");
}

/** The other half of the heading when the refund is shared over several payouts. */
export function shareLine(adjustment: ReviewAdjustment): string | null {
  return adjustment.sharePence === adjustment.refundPence
    ? null
    : `This payout's share is ${formatStaffMoney(adjustment.sharePence)}.`;
}

/** The status each refund shows in the panel's "Refunds on this order" list. */
export function refundStatusLabel(adjustment: ReviewAdjustment): {
  label: string;
  tone: "warning" | "danger" | "success" | "neutral";
} {
  switch (adjustment.status) {
    case "to_review":
      return { label: "Needs review", tone: "warning" };
    case "waiting_for_refund":
      return { label: "Refund in progress", tone: "neutral" };
    case "refund_failed":
      return { label: "Refund failed", tone: "danger" };
    default: {
      const split = adjustment.split;
      if (split && split.artistPence === 0) return { label: "Paid by LAX", tone: "neutral" };
      return { label: "Reviewed", tone: "success" };
    }
  }
}

/** The refund list's line: "£60.00 · Damaged in transit · Item · Succeeded 14 Dec". */
export function refundListLine(adjustment: ReviewAdjustment): string {
  const status =
    adjustment.status === "waiting_for_refund"
      ? "Requested"
      : adjustment.status === "refund_failed"
        ? "Failed"
        : "Succeeded";
  return [
    formatStaffMoney(adjustment.refundPence),
    reasonLabel(adjustment.reason),
    purposeLabel(adjustment.purpose),
    `${status} ${formatStaffDate(adjustment.refundedAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** How the reviewed split reads in the read-only view. */
export function reviewedSummary(adjustment: ReviewAdjustment): string | null {
  const split = adjustment.split;
  if (!split) return null;
  return [
    `Off the artist's payout ${formatStaffMoney(split.artistPence)}`,
    `Delivery, paid by LAX ${formatStaffMoney(split.deliveryPence)}`,
    `Goodwill, paid by LAX ${formatStaffMoney(split.goodwillPence)}`,
  ].join(" · ");
}

/** "Reviewed by R. Patel, Tue 15 Dec". */
export function reviewedBy(adjustment: ReviewAdjustment): string | null {
  if (!adjustment.reviewedAt) return null;
  const who = adjustment.reviewedByName ? ` by ${adjustment.reviewedByName}` : "";
  return `Reviewed${who}, ${formatStaffDate(adjustment.reviewedAt)}`;
}

export type OutcomeKind = "release" | "cancel" | "still_held" | "owed_back" | "reviewed_paid";

export type ReviewOutcome = {
  kind: OutcomeKind;
  /** Every refund's three parts add up to the refund, so the figures below mean something. */
  complete: boolean;
  /** The payout's net once confirmed (not for a paid payout, whose net stays as it was paid). */
  netPence: number;
  refundedPence: number;
  /** What the artist owes back, on a payout already paid, above the threshold. */
  owedBackPence: number;
};

/** What confirming this draft does to the payout, mirroring the server's plan. */
export function reviewOutcome(review: AdminPayoutRefundReview, draft: ReviewDraft): ReviewOutcome {
  const artist = artistPartTotal(review, draft);
  const open = refundsToReview(review);
  const complete = open.every(
    (adjustment) =>
      splitTotal(draft.splits[adjustment.adjustmentId] ?? defaultDraft(adjustment)) ===
      adjustment.sharePence,
  );
  const reviewedArtist = refundsReviewed(review).reduce(
    (sum, adjustment) => sum + (adjustment.split?.artistPence ?? 0),
    0,
  );
  const paid = review.status === "paid";
  if (paid) {
    const owed = Math.max(0, reviewedArtist + artist - review.refundedPence);
    const owedBackPence = owed > REFUND_RECOVER_ABOVE_PENCE ? owed : 0;
    return {
      kind: owedBackPence > 0 ? "owed_back" : "reviewed_paid",
      complete,
      netPence: review.netPence,
      refundedPence: review.refundedPence,
      owedBackPence,
    };
  }
  const refundedPence =
    Math.max(review.refundedPence, reviewedArtist) + (open.length > 0 ? artist : 0);
  const room = review.artistRoomPence;
  const cancels = complete && artist > 0 && artist >= room;
  const netPence = Math.max(0, review.grossPence - review.deductionsPence - refundedPence);
  const kind: OutcomeKind = cancels
    ? "cancel"
    : holdsAfterReview(review)
      ? "still_held"
      : "release";
  return { kind, complete, netPence, refundedPence, owedBackPence: 0 };
}

/** Something other than this review keeps the payout held: another refund, a dispute, or another block. */
export function holdsAfterReview(review: AdminPayoutRefundReview): boolean {
  if (review.disputeOpen || refundsStillOpen(review).length > 0) return true;
  // Holds the review itself clears are the refund review; any other reason stays.
  return review.holds.some((hold) => hold !== "Refund review");
}

/** The three buttons the design words: release, review only, or cancel. */
export function confirmLabel(review: AdminPayoutRefundReview, outcome: ReviewOutcome): string {
  if (review.status === "paid") return "Confirm review";
  if (outcome.kind === "cancel" && outcome.complete) return "Confirm and cancel payout";
  if (refundsStillOpen(review).length > 0 || review.disputeOpen) return "Confirm review";
  // Until the parts add up there is no amount to name.
  return outcome.complete
    ? `Confirm and release ${formatStaffMoney(outcome.netPence)}`
    : "Confirm and release";
}

/** When the payout becomes payable, for the summary's last line. */
export function dueLine(review: AdminPayoutRefundReview): string | null {
  if (review.status === "paid") return null;
  if (!review.possessionRecorded) return "Becomes due 14 days after delivery";
  return `Due ${formatStaffDate(review.payoutDueAt)} once the refund period ends`;
}

export type ReviewSummary = {
  title: string;
  /** "Sale £400.00 − LAX fees £0.00 − refunded £60.00". */
  figures: string | null;
  note: string | null;
};

/** The box under the fields: what the artist will be paid, how it is worked out and when. */
export function reviewSummary(review: AdminPayoutRefundReview, draft: ReviewDraft): ReviewSummary {
  const outcome = reviewOutcome(review, draft);
  const payee = review.payeeName;
  if (!outcome.complete) {
    return {
      title: `Add up the three parts to see what ${payee} will be paid`,
      figures: null,
      note: null,
    };
  }
  if (review.status === "paid") {
    const paidOn = review.paidAt ? ` on ${formatStaffDate(review.paidAt)}` : "";
    const sentence =
      outcome.owedBackPence > 0
        ? `Already paid ${formatStaffMoney(review.netPence)}${paidOn}. ${payee} owes back ${formatStaffMoney(outcome.owedBackPence)}`
        : `Already paid ${formatStaffMoney(review.netPence)}${paidOn}. ${payee} owes nothing back`;
    return {
      title: sentence,
      figures:
        outcome.owedBackPence > 0
          ? "Marked as owed back; recovered by hand."
          : `The part off the artist is ${formatStaffMoney(REFUND_RECOVER_ABOVE_PENCE)} or less, so LAX absorbs it.`,
      note: null,
    };
  }
  if (outcome.kind === "cancel") {
    return {
      title: `${payee}'s payout will be cancelled`,
      figures: `Sale ${formatStaffMoney(review.grossPence)} − LAX fees ${formatStaffMoney(review.deductionsPence)} − refunded ${formatStaffMoney(outcome.refundedPence)}`,
      note: "The refund takes everything the artist would have been paid.",
    };
  }
  return {
    title: `${payee} will be paid ${formatStaffMoney(outcome.netPence)}`,
    figures: `Sale ${formatStaffMoney(review.grossPence)} − LAX fees ${formatStaffMoney(review.deductionsPence)} − refunded ${formatStaffMoney(outcome.refundedPence)}`,
    note: dueLine(review),
  };
}

export type ReviewNotice = {
  tone: "warning";
  title: string;
};

/** The warnings above the figures: another refund still on its way, and an open dispute. */
export function reviewNotices(review: AdminPayoutRefundReview): ReviewNotice[] {
  const notices: ReviewNotice[] = [];
  const open = refundsStillOpen(review);
  if (open.length > 0) {
    const pence = open.reduce((sum, adjustment) => sum + adjustment.refundPence, 0);
    notices.push({
      tone: "warning",
      title: `Another refund on this order, ${formatStaffMoney(pence)}, is still in progress. You can review this one now; the payout stays on hold until the other one goes through.`,
    });
  }
  if (review.disputeOpen) {
    notices.push({
      tone: "warning",
      title:
        "This order has an open dispute. Your review is saved, but the payout stays on hold until the dispute is won or withdrawn.",
    });
  }
  return notices;
}

/**
 * What still holds the payout once this review is saved, in the words of the dialog's own notices
 * and summary: another refund (9.4), an open dispute (D21), delivery not yet recorded.
 */
export function remainingHoldReasons(
  review: Pick<AdminPayoutRefundReview, "disputeOpen" | "possessionRecorded" | "adjustments">,
): { anotherRefund: boolean; dispute: boolean; delivery: boolean } {
  return {
    anotherRefund: refundsStillOpen(review).length > 0,
    dispute: review.disputeOpen,
    delivery: !review.possessionRecorded,
  };
}

/** The toast after a review, from what the server says happened and what held the payout. */
export function reviewToast(
  result: { cancelled: boolean; owedBack: boolean; held: boolean; netPence: number },
  review: Pick<
    AdminPayoutRefundReview,
    "payeeName" | "disputeOpen" | "possessionRecorded" | "adjustments"
  >,
): string {
  const payeeName = review.payeeName;
  if (result.cancelled) return `Refund reviewed. Payout to ${payeeName} cancelled`;
  if (result.owedBack)
    return `Refund reviewed. ${payeeName} owes money back on a payout already paid`;
  if (result.held) {
    const why = remainingHoldReasons(review);
    if (why.dispute && why.anotherRefund) {
      return `Refund reviewed. Payout to ${payeeName} is still on hold for another refund and an open dispute`;
    }
    if (why.dispute) {
      return `Refund reviewed. Your review is saved, but the payout to ${payeeName} stays on hold until the dispute is won or withdrawn`;
    }
    if (why.anotherRefund) {
      return `Refund reviewed. Payout to ${payeeName} is still on hold for another refund`;
    }
    if (why.delivery) {
      return `Refund reviewed. Payout to ${payeeName} becomes due 14 days after delivery`;
    }
    return `Refund reviewed. Payout to ${payeeName} is still on hold`;
  }
  return `Refund reviewed. Payout of ${formatStaffMoney(result.netPence)} to ${payeeName} released`;
}

/** The request body for the review API, from the figures the reviewer saw and typed. */
export function reviewRequest(
  review: AdminPayoutRefundReview,
  draft: ReviewDraft,
): RefundReviewBody | null {
  const adjustments: RefundReviewBody["adjustments"] = [];
  for (const adjustment of refundsToReview(review)) {
    const split = draft.splits[adjustment.adjustmentId];
    if (
      !split ||
      split.artistPence === null ||
      split.deliveryPence === null ||
      split.goodwillPence === null
    ) {
      return null;
    }
    adjustments.push({
      adjustmentId: adjustment.adjustmentId,
      version: adjustment.version,
      artistPence: split.artistPence,
      deliveryPence: split.deliveryPence,
      goodwillPence: split.goodwillPence,
    });
  }
  if (adjustments.length === 0) return null;
  const note = draft.note.trim();
  return {
    payoutVersion: review.payoutVersion,
    adjustments,
    ...(draftChanged(review, draft) && note
      ? { note: note.slice(0, REFUND_REVIEW_NOTE_MAX_LENGTH) }
      : {}),
  };
}

export type ReviewMode =
  /** Refunds are waiting and the person may review them. */
  | "review"
  /** Refunds are waiting but this role may only look. */
  | "view_only"
  /** Everything on the payout has been reviewed. */
  | "reviewed"
  /** Nothing to review: refunds are still on their way, or there are none. */
  | "nothing_to_review";

export function reviewMode(
  review: AdminPayoutRefundReview,
  options: { canReview: boolean },
): ReviewMode {
  if (refundsToReview(review).length > 0) return options.canReview ? "review" : "view_only";
  if (refundsReviewed(review).length > 0) return "reviewed";
  return "nothing_to_review";
}

export const REFUND_REVIEW_DIALOG_TITLE = "Review refund and release payout";
export const REVIEW_LOAD_FAILED = "The payout didn't load. Try again.";
export const REVIEW_PERMISSION_REFUSED =
  "Your role can't review refunds. Finance or an Administrator can.";

/** Why the confirm button waits: the first refund whose parts do not yet add up to it. */
export function waitingReason(review: AdminPayoutRefundReview, draft: ReviewDraft): string | null {
  for (const adjustment of refundsToReview(review)) {
    if (adjustment.defaultSplit !== null) continue;
    const split = draft.splits[adjustment.adjustmentId] ?? defaultDraft(adjustment);
    if (splitTotal(split) !== adjustment.sharePence) {
      return refundReviewSplitMessage(formatStaffMoney(adjustment.sharePence));
    }
  }
  return null;
}

/*
 * What the review keeps while the reviewer signs in again ("Confirm it's you" leaves the page).
 * It is put back, never sent: the person checks it and confirms again themselves.
 */

/** The step-up draft key for one payout's review. */
export function reviewDraftKey(payoutId: string): string {
  return `payout-refund-review:${payoutId}`;
}

/** What was on screen and what was typed over it, as kept across the sign-in. */
export type SavedReview = {
  payoutId: string;
  /** The payout as the reviewer was shown it: its versions say whether the figures moved. */
  review: AdminPayoutRefundReview;
  draft: ReviewDraft;
};

export function saveReview(
  payoutId: string,
  review: AdminPayoutRefundReview,
  draft: ReviewDraft,
): SavedReview {
  return { payoutId, review, draft };
}

function isPence(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);
}

/** A kept review read back from storage, checked field by field, or null. */
export function parseSavedReview(raw: unknown): SavedReview | null {
  if (!raw || typeof raw !== "object") return null;
  const saved = raw as Record<string, unknown>;
  const review = saved.review as Record<string, unknown> | null | undefined;
  const draft = saved.draft as Record<string, unknown> | null | undefined;
  if (typeof saved.payoutId !== "string" || !review || !draft) return null;
  if (!Number.isInteger(review.payoutVersion) || !Array.isArray(review.adjustments)) return null;
  for (const adjustment of review.adjustments as unknown[]) {
    const entry = adjustment as Record<string, unknown> | null;
    if (
      !entry ||
      typeof entry.adjustmentId !== "string" ||
      !Number.isInteger(entry.version) ||
      typeof entry.status !== "string"
    ) {
      return null;
    }
  }
  const splits = draft.splits as Record<string, Record<string, unknown>> | null | undefined;
  if (!splits || typeof splits !== "object" || typeof draft.note !== "string") return null;
  const clean: Record<string, SplitDraft> = {};
  for (const [id, split] of Object.entries(splits)) {
    if (
      !split ||
      !isPence(split.artistPence) ||
      !isPence(split.deliveryPence) ||
      !isPence(split.goodwillPence)
    ) {
      return null;
    }
    clean[id] = {
      artistPence: split.artistPence,
      deliveryPence: split.deliveryPence,
      goodwillPence: split.goodwillPence,
    };
  }
  return {
    payoutId: saved.payoutId,
    review: review as unknown as AdminPayoutRefundReview,
    draft: { splits: clean, note: draft.note.slice(0, REFUND_REVIEW_NOTE_MAX_LENGTH) },
  };
}

function sameVersions(a: AdminPayoutRefundReview, b: AdminPayoutRefundReview): boolean {
  if (a.payoutVersion !== b.payoutVersion || a.adjustments.length !== b.adjustments.length) {
    return false;
  }
  return b.adjustments.every(
    (adjustment) =>
      a.adjustments.find((candidate) => candidate.adjustmentId === adjustment.adjustmentId)
        ?.version === adjustment.version,
  );
}

/**
 * The draft to show after coming back from signing in. Nothing comes back for another payout.
 * When the figures are the ones the reviewer saw, what they typed returns as it was; when they
 * moved meanwhile, only what still applies is kept (as after a conflict) and `changed` says so.
 */
export function restoreReview(
  saved: SavedReview | null,
  payoutId: string,
  current: AdminPayoutRefundReview,
): { draft: ReviewDraft; changed: boolean } | null {
  if (!saved || saved.payoutId !== payoutId) return null;
  if (!sameVersions(saved.review, current)) {
    return { draft: carryDraft(saved.review, current, saved.draft), changed: true };
  }
  const fresh = initialDraft(current);
  const splits: Record<string, SplitDraft> = {};
  for (const [id, split] of Object.entries(fresh.splits)) {
    splits[id] = saved.draft.splits[id] ?? split;
  }
  return { draft: { splits, note: saved.draft.note }, changed: false };
}

/** The address to come back to: this page's query with the payout's panel open and the dialog asked for. */
export function reviewReturnSearch(search: string, payoutId: string, panelParam: string): string {
  const params = new URLSearchParams(search);
  params.set(panelParam, payoutId);
  params.set("review", "1");
  return `?${params.toString()}`;
}
