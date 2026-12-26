"use client";

import { keepStepUpDraft, takeStepUpDraft } from "@/components/step-up-reauth.client";
import { useAdminAction } from "@/components/use-admin-action.client";
import type { AdminMutationResult } from "@/server/application/admin-mutation-result";
import {
  loadPayoutRefundReview,
  reviewPayoutRefund,
} from "@/server/application/admin-operations-actions.server";
import {
  NOTE_FIELD_ID,
  NOT_STATED_HINT,
  REFUND_REVIEW_DIALOG_TITLE,
  REVIEW_LOAD_FAILED,
  REVIEW_PERMISSION_REFUSED,
  type ReviewAdjustment,
  type ReviewDraft,
  SPLIT_FIELDS,
  type SavedReview,
  type SplitField,
  addsUpLine,
  carryDraft,
  confirmLabel,
  defaultDraft,
  draftChanged,
  errorSummary,
  hasErrors,
  initialDraft,
  parseSavedReview,
  refundHeading,
  refundStatusLabel,
  refundsReviewed,
  refundsToReview,
  restoreReview,
  reviewDraftKey,
  reviewMode,
  reviewNotices,
  reviewOutcome,
  reviewRequest,
  reviewReturnSearch,
  reviewSummary,
  reviewToast,
  reviewedBy,
  saveReview,
  shareLine,
  showsErrorSummary,
  splitBlockId,
  splitFieldId,
  validateReview,
  waitingReason,
  waitsForSplit,
} from "@/server/domain/payout-refund-review.vm";
import { payoutsList } from "@/server/domain/sales-lists.vm";
import {
  type AdminPayoutRefundReview,
  REFUND_REVIEW_NOTE_MAX_LENGTH,
  SHOP_API_ERROR_CODES,
} from "@auction/shop-contracts";
import {
  Field,
  FieldError,
  FormErrorSummary,
  KeyValueList,
  MoneyInput,
  Notice,
  Skeleton,
  StaffButton,
  StaffDialog,
  StaffFormDialog,
  TextArea,
  formatStaffMoney,
  toast,
} from "@auction/staff-ui";
import { Check } from "@auction/staff-ui/icons";
import { useCallback, useEffect, useRef, useState } from "react";

type Loaded =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; review: AdminPayoutRefundReview };

type Failure = Exclude<AdminMutationResult<unknown>, { ok: true }>;

/**
 * Review the refunds waiting on one artist payout: confirm the proposed split, or change it with a
 * reason, and so release the hold. The dialog reads the payout when it opens, sends back the
 * versions it showed, and starts again from the current figures if the server says they moved
 * (nothing was saved). Money moves, so the API asks for a recent sign-in; the kit's "Confirm it's
 * you" dialog takes the person through it. One idempotency key covers every retry of the same
 * review, so a dropped connection never reviews twice.
 */
export function RefundReviewDialog({
  payoutId,
  open,
  onOpenChange,
  onReviewed,
  canReview,
  readOnly = false,
}: {
  payoutId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The review was saved: whatever shows this payout's refunds reads them again. */
  onReviewed?: () => void;
  canReview: boolean;
  /** Opened from a reviewed refund: the confirmed split, who reviewed it, when and why. Nothing to edit. */
  readOnly?: boolean;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [draft, setDraft] = useState<ReviewDraft>({ splits: {}, note: "" });
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [changed, setChanged] = useState(false);
  const [refused, setRefused] = useState(false);
  // The server's own words, for a refusal nothing else on the screen says.
  const [showFailure, setShowFailure] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Signing in again leaves the page: the split, the reason and the versions it was typed against
  // are kept for the return, and put back for the person to check. They are never sent by
  // themselves, and the way back reopens this dialog on the same payout.
  const action = useAdminAction({
    keepDraft: () => {
      if (loaded.status !== "ready") return;
      keepStepUpDraft(reviewDraftKey(payoutId), saveReview(payoutId, loaded.review, draft));
    },
    returnSearch: () =>
      reviewReturnSearch(window.location.search, payoutId, payoutsList.config.panelParam),
  });
  // Read once: a kept review comes back for this payout only, and only the first time it opens.
  const kept = useRef<SavedReview | null | undefined>(undefined);
  const forgetKept = useCallback(() => {
    // Looking at a reviewed refund never touches a review kept for the payout.
    if (readOnly) return;
    kept.current = null;
    takeStepUpDraft(reviewDraftKey(payoutId));
  }, [payoutId, readOnly]);

  /**
   * Reads the payout. After a conflict `keep` holds what was on screen: the figures refresh in
   * place and what the reviewer typed stays where it still applies.
   */
  const load = useCallback(
    async (keep?: { review: AdminPayoutRefundReview; draft: ReviewDraft }) => {
      if (!keep) setLoaded({ status: "loading" });
      if (!readOnly && !keep && kept.current === undefined) {
        kept.current = parseSavedReview(takeStepUpDraft(reviewDraftKey(payoutId)));
      }
      let result: Awaited<ReturnType<typeof loadPayoutRefundReview>>;
      try {
        result = await loadPayoutRefundReview(payoutId);
      } catch {
        result = { status: "failed" };
      }
      if (result.status !== "ok") {
        setLoaded({ status: "failed" });
        return;
      }
      setLoaded({ status: "ready", review: result.data });
      // Back from signing in again: the typed split returns when the figures are the ones it was
      // typed against; when they moved, what still applies stays and the notice says so.
      const restored =
        keep || readOnly ? null : restoreReview(kept.current ?? null, payoutId, result.data);
      if (restored?.changed) setChanged(true);
      setDraft(
        restored
          ? restored.draft
          : keep
            ? carryDraft(keep.review, result.data, keep.draft)
            : initialDraft(result.data),
      );
      setFailedSubmits(0);
    },
    [payoutId, readOnly],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry press.
  useEffect(() => {
    if (open) void load();
  }, [open, load, attempt]);

  const review = loaded.status === "ready" ? loaded.review : null;
  const mode = review ? (readOnly ? "reviewed" : reviewMode(review, { canReview })) : null;
  const errors = review ? validateReview(review, draft) : null;
  const attempted = failedSubmits > 0;
  const shown = attempted && errors ? errors : { split: {}, item: {}, note: null };
  const lines = review && errors && attempted ? errorSummary(review, errors) : [];
  // Two or more problems get the summary; a single one is shown on its field alone.
  const summary = showsErrorSummary(lines) ? lines : [];
  const lone = useRef<string | null>(null);
  lone.current = lines.length === 1 ? (lines[0]?.fieldId ?? null) : null;

  useEffect(() => {
    if (failedSubmits === 0 || !lone.current) return;
    document.getElementById(lone.current)?.focus();
  }, [failedSubmits]);

  async function submit() {
    if (!review || !errors) return;
    const body = reviewRequest(review, draft);
    if (hasErrors(errors) || !body) {
      setFailedSubmits((count) => count + 1);
      return;
    }
    setChanged(false);
    setRefused(false);
    setShowFailure(false);
    let failure: Failure | null = null;
    const ok = await action.run(
      async () => {
        let result: Awaited<ReturnType<typeof reviewPayoutRefund>>;
        try {
          result = await reviewPayoutRefund({
            payoutId,
            body,
            idempotencyKey: action.idempotencyKey,
          });
        } catch {
          // A dropped connection is a failed send, not a silent one: Retry, with the same key.
          result = { ok: false, kind: "failed", message: "Action failed. Try again." };
        }
        if (!result.ok) failure = result;
        return result;
      },
      (result) => reviewToast(result, review),
      "review this refund",
    );
    if (ok) {
      forgetKept();
      onReviewed?.();
      onOpenChange(false);
      return;
    }
    const refusal = failure as Failure | null;
    if (!refusal) return;
    if (refusal.kind === "conflict" && refusal.code === SHOP_API_ERROR_CODES.FIGURES_CHANGED) {
      // Nothing was saved. Show the figures as they are now, and keep what was typed.
      setChanged(true);
      await load({ review, draft });
    } else if (refusal.kind === "forbidden") {
      setRefused(true);
    } else if (refusal.kind === "failed") {
      toast.error(refusal.message, { action: { label: "Retry", onClick: () => void submit() } });
    } else {
      // A refusal in the server's words (validation, or the session ending) stays in the dialog.
      setShowFailure(true);
      if (refusal.kind === "validation") setFailedSubmits((count) => count + 1);
    }
  }

  const dialogOpenChange = (next: boolean) => {
    if (!next) {
      setChanged(false);
      forgetKept();
    }
    onOpenChange(next);
  };

  const guardedOpenChange = (next: boolean) => {
    // A decision on its way is never abandoned half-sent.
    if (!next && action.pending) return;
    dialogOpenChange(next);
  };
  const cancel = (
    <StaffButton
      variant="secondary"
      disabled={action.pending}
      onClick={() => guardedOpenChange(false)}
    >
      Cancel
    </StaffButton>
  );

  // One dialog for every state, so it never closes and reopens as the payout loads: a reviewer's
  // is the form dialog throughout, a read-only role's the plain one.
  if (!review || !mode) {
    const failed = loaded.status === "failed";
    const loading = (
      <>
        {changed ? <ChangedNotice /> : null}
        {failed ? (
          <Notice
            tone="danger"
            alert
            title={REVIEW_LOAD_FAILED}
            actions={
              <StaffButton size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </StaffButton>
            }
          />
        ) : (
          <ReviewSkeleton />
        )}
      </>
    );
    if (canReview) {
      return (
        <>
          <StaffFormDialog
            open={open}
            onOpenChange={guardedOpenChange}
            title={REFUND_REVIEW_DIALOG_TITLE}
            size="md"
            submitLabel="Confirm and release"
            pending={action.pending}
            submitDisabled
            onSubmit={() => undefined}
          >
            {loading}
          </StaffFormDialog>
          {action.stepUpDialog}
        </>
      );
    }
    return (
      <>
        <StaffDialog
          open={open}
          onOpenChange={guardedOpenChange}
          title={REFUND_REVIEW_DIALOG_TITLE}
          size="md"
          footer={
            <>
              {cancel}
              <StaffButton variant="primary" disabled>
                Confirm and release
              </StaffButton>
            </>
          }
        >
          <div className="flex flex-col gap-4">{loading}</div>
        </StaffDialog>
        {action.stepUpDialog}
      </>
    );
  }

  const facts = (
    <KeyValueList
      items={[
        { label: "Payee", value: review.payeeName },
        { label: "Order", value: review.orderReference },
        { label: "Item", value: review.itemLabel },
        { label: "Sale price", value: formatStaffMoney(review.grossPence), numeric: true },
      ]}
    />
  );

  // Looking only: a role that may not review, a payout already reviewed, or nothing to review.
  if (mode !== "review") {
    const shownRefunds = readOnly ? refundsReviewed(review) : review.adjustments;
    return (
      <>
        <StaffDialog
          open={open}
          onOpenChange={guardedOpenChange}
          title={REFUND_REVIEW_DIALOG_TITLE}
          size="md"
          footer={
            <StaffButton variant="secondary" onClick={() => guardedOpenChange(false)}>
              Close
            </StaffButton>
          }
        >
          <div className="flex flex-col gap-4">
            {changed ? <ChangedNotice /> : null}
            {mode === "view_only" ? <Notice tone="info" title={REVIEW_PERMISSION_REFUSED} /> : null}
            {facts}
            {shownRefunds.length === 0 ? (
              <Notice tone="info" title="No refunds on this payout" />
            ) : (
              shownRefunds.map((adjustment) => (
                <ReadOnlyRefund key={adjustment.adjustmentId} adjustment={adjustment} />
              ))
            )}
          </div>
        </StaffDialog>
        {action.stepUpDialog}
      </>
    );
  }

  const outcome = reviewOutcome(review, draft);
  const summaryBox = reviewSummary(review, draft);
  const isChanged = draftChanged(review, draft);
  const notices = reviewNotices(review);
  const submitDisabled = waitsForSplit(review, draft);
  const waiting = waitingReason(review, draft);

  function setSplit(adjustmentId: string, field: SplitField, pence: number | null) {
    setDraft((current) => ({
      ...current,
      splits: {
        ...current.splits,
        [adjustmentId]: {
          ...(current.splits[adjustmentId] ?? {
            artistPence: null,
            deliveryPence: null,
            goodwillPence: null,
          }),
          [field]: pence,
        },
      },
    }));
  }

  return (
    <>
      <StaffFormDialog
        open={open}
        onOpenChange={guardedOpenChange}
        title={REFUND_REVIEW_DIALOG_TITLE}
        size="md"
        submitLabel={confirmLabel(review, outcome)}
        pending={action.pending}
        submitDisabled={submitDisabled}
        {...(submitDisabled && waiting ? { submitDisabledReason: waiting } : {})}
        onSubmit={() => void submit()}
      >
        <FormErrorSummary errors={summary} focusKey={failedSubmits} />
        {changed ? <ChangedNotice /> : null}
        {refused ? <Notice tone="danger" alert title={REVIEW_PERMISSION_REFUSED} /> : null}
        {notices.map((notice) => (
          <Notice key={notice.title} tone={notice.tone} title={notice.title} />
        ))}
        {showFailure && !action.pending ? action.error : null}
        {facts}
        {refundsToReview(review).map((adjustment) => {
          const split = draft.splits[adjustment.adjustmentId] ?? defaultDraft(adjustment);
          const line = addsUpLine(adjustment, split);
          const blockError = shown.split[adjustment.adjustmentId];
          const itemError = shown.item[adjustment.adjustmentId];
          const note = shareLine(adjustment);
          const blockId = splitBlockId(adjustment.adjustmentId);
          const addsUpId = `${blockId}-adds-up`;
          const hintId = `${blockId}-hint`;
          return (
            <fieldset
              key={adjustment.adjustmentId}
              id={blockId}
              aria-labelledby={`${blockId}-heading`}
              className="flex flex-col gap-3"
            >
              <h3 id={`${blockId}-heading`} className="text-staff-sm font-semibold text-staff-fg">
                {refundHeading(adjustment)}
              </h3>
              {note ? <p className="text-staff-sm text-staff-muted">{note}</p> : null}
              {adjustment.defaultSplit === null ? (
                <p id={hintId} className="text-staff-sm text-staff-muted">
                  {NOT_STATED_HINT}
                </p>
              ) : null}
              {adjustment.reopenedReason === "refund_reversed" ? (
                <p className="text-staff-sm text-staff-muted">
                  The buyer's bank sent this refund back. Usually nothing comes off the artist.
                </p>
              ) : null}
              {SPLIT_FIELDS.map(({ field, label }) => {
                const fieldId = splitFieldId(adjustment.adjustmentId, field);
                const own = field === "artistPence" ? itemError : undefined;
                // The field's own error, then the block's, then the running total and the hint.
                const describedBy = [
                  own ? `${fieldId}-error` : null,
                  blockError ? `${blockId}-error` : null,
                  addsUpId,
                  adjustment.defaultSplit === null ? hintId : null,
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <Field key={field} label={label} id={fieldId} error={own}>
                    <MoneyInput
                      value={split[field]}
                      readOnly={action.pending}
                      invalid={Boolean(own || blockError)}
                      aria-describedby={describedBy}
                      onValueChange={(pence) => setSplit(adjustment.adjustmentId, field, pence)}
                    />
                  </Field>
                );
              })}
              <p
                id={addsUpId}
                className={
                  line.matches
                    ? "flex items-center gap-1.5 text-staff-sm text-staff-muted"
                    : "flex items-center gap-1.5 text-staff-sm text-staff-fg"
                }
                aria-live="polite"
              >
                {line.text}
                {line.matches ? <Check aria-hidden className="size-4" /> : null}
                <span className="sr-only">{line.matches ? "(matches)" : "(does not match)"}</span>
              </p>
              {blockError ? (
                <FieldError id={`${blockId}-error`} announce>
                  {blockError}
                </FieldError>
              ) : null}
            </fieldset>
          );
        })}
        {isChanged ? (
          <div className="flex flex-col gap-2">
            <Field
              label="Reason for the change"
              description="Kept with the payout and shown on the order's timeline."
              id={NOTE_FIELD_ID}
              error={shown.note ?? undefined}
            >
              <TextArea
                rows={3}
                maxLength={REFUND_REVIEW_NOTE_MAX_LENGTH}
                value={draft.note}
                readOnly={action.pending}
                onChange={(event) => {
                  const note = event.target.value;
                  setDraft((current) => ({ ...current, note }));
                }}
              />
            </Field>
            <div>
              <StaffButton
                variant="link"
                size="sm"
                disabled={action.pending}
                onClick={() => {
                  setDraft(initialDraft(review));
                  // The reason field goes with it; keep focus in the form, on the first figure.
                  const first = refundsToReview(review)[0];
                  if (first) {
                    const id = splitFieldId(first.adjustmentId, "artistPence");
                    requestAnimationFrame(() => document.getElementById(id)?.focus());
                  }
                }}
              >
                Reset to default
              </StaffButton>
            </div>
          </div>
        ) : null}
        <Notice tone="info" quiet title={summaryBox.title}>
          {summaryBox.figures ? <span className="block">{summaryBox.figures}</span> : null}
          {summaryBox.note ? <span className="block">{summaryBox.note}</span> : null}
        </Notice>
      </StaffFormDialog>
      {action.stepUpDialog}
    </>
  );
}

function ChangedNotice() {
  return (
    <Notice
      tone="warning"
      alert
      title="This payout changed while you were reviewing it: a refund was added or reviewed by someone else. Check the figures again."
    />
  );
}

function ReviewSkeleton() {
  return (
    <output aria-label="Loading the payout" className="flex flex-col gap-4">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </output>
  );
}

/** One refund in the read-only view: what it was, its split once reviewed, who reviewed it and why. */
function ReadOnlyRefund({ adjustment }: { adjustment: ReviewAdjustment }) {
  const status = refundStatusLabel(adjustment);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-staff-sm font-semibold text-staff-fg">{refundHeading(adjustment)}</h3>
      <KeyValueList
        items={[
          ...(adjustment.split ? [] : [{ label: "Status", value: status.label }]),
          ...(adjustment.split
            ? [
                {
                  label: "Item, off the artist's payout",
                  value: formatStaffMoney(adjustment.split.artistPence),
                  numeric: true,
                },
                {
                  label: "Delivery, paid by LAX",
                  value: formatStaffMoney(adjustment.split.deliveryPence),
                  numeric: true,
                },
                {
                  label: "Goodwill, paid by LAX",
                  value: formatStaffMoney(adjustment.split.goodwillPence),
                  numeric: true,
                },
              ]
            : adjustment.defaultSplit
              ? [
                  {
                    label: "Proposed split",
                    value: `Item ${formatStaffMoney(adjustment.defaultSplit.artistPence)}, delivery ${formatStaffMoney(adjustment.defaultSplit.deliveryPence)}, goodwill ${formatStaffMoney(adjustment.defaultSplit.goodwillPence)}`,
                  },
                ]
              : []),
          ...(adjustment.note ? [{ label: "Reason for the change", value: adjustment.note }] : []),
        ]}
      />
      {reviewedBy(adjustment) ? (
        <p className="text-staff-sm text-staff-muted">{reviewedBy(adjustment)}</p>
      ) : null}
    </section>
  );
}
