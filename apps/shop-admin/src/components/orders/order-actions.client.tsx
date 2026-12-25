"use client";

import { GuestErasureDialog } from "@/components/orders/guest-erasure-dialog.client";
import {
  GalleryRefundFields,
  RefundDialog,
  checkGalleryRefund,
} from "@/components/orders/refund-dialog.client";
import { RefundedOutsideDialog } from "@/components/orders/refund-outside-dialog.client";
import { RefundReplacedDialog } from "@/components/orders/refund-replaced-dialog.client";
import { useAdminAction } from "@/components/use-admin-action.client";
import {
  cancelOrderAfterPossession,
  createProductionTask,
  retryOrderRefund,
  updateFramingTask,
} from "@/server/application/admin-operations-actions.server";
import { GUEST_ERASURE_COPY, guestErasureMenuReason } from "@/server/domain/guest-erasure.vm";
import {
  cancelAfterPossessionDescription,
  framingDueLabel,
  orderLineLabel,
  presentFramingTaskStatus,
} from "@/server/domain/order-detail.vm";
import type {
  AdminGalleryPaymentMethod,
  AdminGuestErasureState,
  AdminOrderDetail,
} from "@auction/shop-contracts";
import {
  type CancellationStockOutcome,
  type FramingTaskStatus,
  framingTaskFinished,
  framingTaskNextSteps,
} from "@auction/shop-domain";
import {
  ConfirmActionDialog,
  type EntityOption,
  FormErrorSummary,
  OverflowMenu,
  StaffButton,
  StaffFormDialog,
  StatusBadge,
  formatGbp,
  toast,
} from "@auction/staff-ui";
import {
  Copy,
  CreditCard,
  Eraser,
  Factory,
  HandCoins,
  Replace,
  RotateCw,
  Undo2,
  XCircle,
} from "@auction/staff-ui/icons";
import { type ReactNode, useId, useState } from "react";

/**
 * The order page's actions. The refund button appears only for roles allowed to refund and only
 * while there is money left to refund; everything else sits in the overflow menu, with erasing a
 * guest's data last, as the one destructive action, saying why when it has to wait.
 */
export function OrderHeaderActions({
  detail,
  canRefund,
  guestErasure = null,
}: {
  detail: AdminOrderDetail;
  canRefund: boolean;
  /** A guest's order, for people who may erase guest data: whether it can happen now. */
  guestErasure?: { state: AdminGuestErasureState; email: string } | null;
}) {
  const [refunding, setRefunding] = useState(false);
  const [erasing, setErasing] = useState(false);
  return (
    <>
      <OverflowMenu
        actions={[
          {
            id: "copy",
            label: "Copy order ID",
            icon: Copy,
            onSelect: () => {
              void navigator.clipboard
                ?.writeText(detail.orderId)
                .then(() => toast.success("Order ID copied"));
            },
          },
          ...(detail.stripePaymentIntentId
            ? [
                {
                  id: "stripe",
                  label: "View payment in Stripe",
                  icon: CreditCard,
                  onSelect: () =>
                    window.open(
                      `https://dashboard.stripe.com/payments/${encodeURIComponent(detail.stripePaymentIntentId ?? "")}`,
                      "_blank",
                      "noopener",
                    ),
                },
              ]
            : []),
          ...(guestErasure
            ? [
                {
                  id: "erase-guest",
                  label: GUEST_ERASURE_COPY.menuItem,
                  icon: Eraser,
                  tone: "danger" as const,
                  requires: "lead.erase",
                  ...(guestErasure.state.allowed
                    ? {}
                    : {
                        disabledReason:
                          guestErasureMenuReason(guestErasure.state, detail.reference) ??
                          GUEST_ERASURE_COPY.unavailable,
                      }),
                  onSelect: () => setErasing(true),
                },
              ]
            : []),
        ]}
      />
      {guestErasure ? (
        <GuestErasureDialog
          open={erasing}
          onOpenChange={setErasing}
          guestCustomerId={guestErasure.state.guestCustomerId}
          email={guestErasure.email}
        />
      ) : null}
      {canRefund ? (
        <>
          <StaffButton
            variant="primary"
            requires="refund.write"
            icon={<Undo2 aria-hidden />}
            onClick={() => setRefunding(true)}
          >
            Refund
          </StaffButton>
          <RefundDialog detail={detail} open={refunding} onOpenChange={setRefunding} />
        </>
      ) : null}
    </>
  );
}

type Line = AdminOrderDetail["lines"][number];

/**
 * A line's production: send it with one click (its edition comes from the line, so nothing is
 * typed), shown as pending at once and confirmed by the refresh. A refusal stays beside the
 * button until the next attempt; one that needs a recent sign-in opens "Confirm it's you".
 */
export function SendToProductionButton({ line }: { line: Line }) {
  const action = useAdminAction();
  const [sent, setSent] = useState(false);
  if (!line.editionId) return null;
  const editionId = line.editionId;
  if (sent) {
    return <span className="text-staff-sm text-staff-muted">Sending…</span>;
  }
  return (
    <InlineActionFailure error={action.error}>
      <StaffButton
        size="sm"
        variant="secondary"
        requires="production.write"
        icon={<Factory aria-hidden />}
        loading={action.pending}
        onClick={async () => {
          setSent(true);
          const ok = await action.run(
            () =>
              createProductionTask({
                orderLineId: line.orderLineId,
                editionId,
                idempotencyKey: action.idempotencyKey,
              }),
            `${orderLineLabel(line)} sent to production`,
            `send ${orderLineLabel(line)} to production`,
          );
          if (!ok) setSent(false);
        }}
      >
        Send to production
      </StaffButton>
      {action.stepUpDialog}
    </InlineActionFailure>
  );
}

/**
 * A row button with its failure underneath, kept on screen beside the control it concerns (FBK-1)
 * rather than in a toast that disappears.
 */
function InlineActionFailure({
  error,
  children,
}: {
  error: ReactNode;
  children: ReactNode;
}) {
  if (!error) return <>{children}</>;
  return (
    <span className="flex w-full min-w-0 flex-col items-end gap-2 sm:w-auto sm:max-w-80">
      {children}
      <span className="w-full text-left">{error}</span>
    </span>
  );
}

const FRAMING_STEP_LABEL: Partial<Record<FramingTaskStatus, string>> = {
  framing: "Start framing",
  framed: "Mark framed",
  completed: "Mark done",
};

/**
 * The one step that moves a frame's work on (start, framed, done), with the version staff saw so
 * a change made meanwhile is refused. Shown nowhere once the work cannot move.
 */
export function FramingStepButton({
  task,
  label,
  canMove,
}: {
  task: { taskId: string; status: FramingTaskStatus; version: number };
  /** What the toast names: "Framing: Natural oak frame". */
  label: string;
  canMove: boolean;
}) {
  const action = useAdminAction();
  const next = canMove
    ? framingTaskNextSteps(task.status).find((step) => FRAMING_STEP_LABEL[step])
    : undefined;
  if (!next) return null;
  const step = FRAMING_STEP_LABEL[next] ?? "";
  return (
    <InlineActionFailure error={action.error}>
      <StaffButton
        size="sm"
        variant="secondary"
        requires="production.write"
        loading={action.pending}
        onClick={() =>
          action.run(
            () =>
              updateFramingTask({
                taskId: task.taskId,
                status: next,
                expectedVersion: task.version,
                idempotencyKey: action.idempotencyKey,
              }),
            `${label}: ${presentFramingTaskStatus(next).label.toLowerCase()}`,
            step.toLowerCase(),
          )
        }
      >
        {step}
      </StaffButton>
      {action.stepUpDialog}
    </InlineActionFailure>
  );
}

/**
 * A frame's work on the order page: when it is due, where it stands and the step that moves it
 * on. Cancelling the framing is not offered here; it goes with a refund of the frame.
 */
export function FramingTaskControl({
  line,
  canMove,
  refund,
}: {
  line: Line;
  canMove: boolean;
  /** The frame's own refund, which replaces the work state: nothing is made for a refunded frame. */
  refund: "refunded" | "refund_pending" | null;
}) {
  const task = line.framing?.task;
  if (!task) return null;
  if (refund) {
    return (
      <StatusBadge tone={refund === "refunded" ? "success" : "warning"}>
        {refund === "refunded" ? "Refunded" : "Refund pending"}
      </StatusBadge>
    );
  }
  const presented = presentFramingTaskStatus(task.status);
  const waitsForPrint = task.status === "queued" && !line.framing?.printStarted;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {!framingTaskFinished(task.status) ? (
        <span className="whitespace-nowrap text-staff-xs text-staff-muted tabular-nums">
          {framingDueLabel(task.dueAt)}
        </span>
      ) : null}
      <StatusBadge tone={presented.tone}>{presented.label}</StatusBadge>
      {waitsForPrint && canMove ? (
        <span className="whitespace-nowrap text-staff-xs text-staff-muted">
          Start the print first
        </span>
      ) : (
        <FramingStepButton task={task} label={orderLineLabel(line)} canMove={canMove} />
      )}
    </span>
  );
}

/**
 * Puts a failed refund back in the queue to be sent to the customer's card, once confirmed. The
 * same refund is reused, so retrying twice never refunds twice. A request that needs a recent
 * sign-in opens the kit's "Confirm it's you" dialog.
 */
export function RetryRefundButton({ refundId, label }: { refundId: string; label: string }) {
  const action = useAdminAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <StaffButton
        size="sm"
        variant="secondary"
        requires="refund.write"
        icon={<RotateCw aria-hidden />}
        aria-label={`Retry refund of ${label}`}
        onClick={() => setConfirming(true)}
      >
        Retry refund
      </StaffButton>
      <ConfirmActionDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Retry refund of ${label}?`}
        description="The same refund is sent to the customer's card again, so it is never paid twice."
        confirmLabel={`Retry refund of ${label}`}
        loading={action.pending}
        onConfirm={async () => {
          const ok = await action.run(
            () => retryOrderRefund({ refundId, idempotencyKey: action.idempotencyKey }),
            `Refund of ${label} sent again`,
            `retry the refund of ${label}`,
          );
          if (ok) setConfirming(false);
        }}
      >
        {action.error}
      </ConfirmActionDialog>
      {action.stepUpDialog}
    </>
  );
}

/**
 * What staff can do with a refund that failed for good: send it again; when the customer was
 * refunded another way, record that (it asks for the reference and a reason); or, when a later
 * refund here took its place, close it as replaced by that one.
 */
export function FailedRefundActions({
  refundId,
  amountPence,
  itemLabel,
  failureReason,
  replacements,
}: {
  refundId: string;
  amountPence: number;
  itemLabel: string;
  failureReason: string | null;
  /** The order's later refunds that are pending or paid; none means nothing can replace it yet. */
  replacements: readonly EntityOption[];
}) {
  const [settling, setSettling] = useState(false);
  const [replacing, setReplacing] = useState(false);
  return (
    <>
      <RetryRefundButton refundId={refundId} label={formatGbp(amountPence)} />
      <StaffButton
        size="sm"
        variant="secondary"
        requires="refund.write"
        icon={<HandCoins aria-hidden />}
        aria-label={`Mark refund of ${formatGbp(amountPence)} as refunded outside lax`}
        onClick={() => setSettling(true)}
      >
        Mark as refunded outside lax
      </StaffButton>
      <StaffButton
        size="sm"
        variant="secondary"
        requires="refund.write"
        icon={<Replace aria-hidden />}
        aria-label={`Close refund of ${formatGbp(amountPence)} as replaced by another refund`}
        onClick={() => setReplacing(true)}
      >
        Replaced by another refund
      </StaffButton>
      {replacing ? (
        <RefundReplacedDialog
          refundId={refundId}
          amountPence={amountPence}
          itemLabel={itemLabel}
          failureReason={failureReason}
          replacements={replacements}
          open={replacing}
          onOpenChange={setReplacing}
        />
      ) : null}
      {settling ? (
        <RefundedOutsideDialog
          refundId={refundId}
          amountPence={amountPence}
          itemLabel={itemLabel}
          failureReason={failureReason}
          open={settling}
          onOpenChange={setSettling}
        />
      ) : null}
    </>
  );
}

/**
 * What cancelling a gallery sale's line says: the same as online, except that the gallery pays
 * the buyer back itself (card terminal, bank transfer or cash), never through Stripe.
 */
export function galleryCancelAfterPossessionDescription(
  refundPence: number,
  stock: CancellationStockOutcome,
  framePence = 0,
  frameMade = false,
): string {
  return cancelAfterPossessionDescription(refundPence, stock, framePence, frameMade).replace(
    "to the customer's card",
    "to the buyer at the gallery, not through Stripe,",
  );
}

/**
 * A line's own actions: cancelling after possession needs the line's edition, taken from it, and
 * says exactly what it refunds. On a gallery sale it also asks how the gallery paid the buyer
 * back, since that refund is paid at the gallery and recorded, never sent to Stripe.
 */
export function OrderLineMenu({
  line,
  cancellation,
  gallerySale = false,
}: {
  line: Line;
  /** What cancelling does; null when the line cannot be cancelled. */
  cancellation: {
    refundPence: number;
    framePence: number;
    frameMade: boolean;
    stock: CancellationStockOutcome;
  } | null;
  /** The order is a gallery sale: its refund is paid at the gallery, not through Stripe. */
  gallerySale?: boolean;
}) {
  const mutation = useAdminAction();
  const [confirming, setConfirming] = useState(false);
  const idPrefix = useId();
  const [galleryMethod, setGalleryMethod] = useState<AdminGalleryPaymentMethod | null>(null);
  const [galleryReference, setGalleryReference] = useState("");
  const [attempts, setAttempts] = useState(0);
  if (cancellation === null || !line.editionId) return null;
  const { refundPence, framePence, frameMade, stock } = cancellation;
  const editionId = line.editionId;
  const menu = (
    <OverflowMenu
      size="icon-sm"
      label={`Actions for ${orderLineLabel(line)}`}
      actions={[
        {
          id: "cancel",
          requires: "refund.write",
          label: "Cancel after possession…",
          icon: XCircle,
          tone: "danger",
          onSelect: () => setConfirming(true),
        },
      ]}
    />
  );
  // `mutation.error` is the danger notice, except for a request that needs a fresh sign-in, which
  // opens "Confirm it's you" (`mutation.stepUpDialog`) instead of a notice.
  const failure = mutation.error;

  if (gallerySale) {
    const checked = checkGalleryRefund({ method: galleryMethod, reference: galleryReference });
    const errors = attempts > 0 && !checked.ok ? checked.errors : {};
    const close = (open: boolean) => {
      setConfirming(open);
      if (!open) {
        setGalleryMethod(null);
        setGalleryReference("");
        setAttempts(0);
      }
    };
    const submit = async () => {
      setAttempts((count) => count + 1);
      if (!checked.ok) return;
      const ok = await mutation.run(
        () =>
          cancelOrderAfterPossession({
            orderLineId: line.orderLineId,
            editionId,
            galleryRefund: checked.galleryRefund,
            idempotencyKey: mutation.idempotencyKey,
          }),
        `Item cancelled. Refund of ${formatGbp(refundPence + framePence)} recorded as paid at the gallery`,
        `cancel ${orderLineLabel(line)}`,
      );
      if (ok) close(false);
    };
    return (
      <>
        {menu}
        <StaffFormDialog
          open={confirming}
          onOpenChange={close}
          title={`Cancel ${orderLineLabel(line)}?`}
          description={galleryCancelAfterPossessionDescription(
            refundPence,
            stock,
            framePence,
            frameMade,
          )}
          submitLabel={`Cancel and record refund of ${formatGbp(refundPence + framePence)}`}
          tone="danger"
          pending={mutation.pending}
          onSubmit={() => void submit()}
        >
          <FormErrorSummary
            focusKey={attempts}
            errors={[
              ...(errors.method ? [{ fieldId: `${idPrefix}-method`, message: errors.method }] : []),
              ...(errors.reference
                ? [{ fieldId: `${idPrefix}-reference`, message: errors.reference }]
                : []),
            ]}
          />
          {failure}
          <GalleryRefundFields
            idPrefix={idPrefix}
            method={galleryMethod}
            reference={galleryReference}
            errors={errors}
            onMethodChange={setGalleryMethod}
            onReferenceChange={setGalleryReference}
          />
        </StaffFormDialog>
        {mutation.stepUpDialog}
      </>
    );
  }

  return (
    <>
      {menu}
      <ConfirmActionDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Cancel ${orderLineLabel(line)}?`}
        description={cancelAfterPossessionDescription(refundPence, stock, framePence, frameMade)}
        confirmLabel={`Cancel and refund ${formatGbp(refundPence + framePence)}`}
        tone="danger"
        loading={mutation.pending}
        onConfirm={async () => {
          const ok = await mutation.run(
            () =>
              cancelOrderAfterPossession({
                orderLineId: line.orderLineId,
                editionId,
                idempotencyKey: mutation.idempotencyKey,
              }),
            "Item cancelled",
            `cancel ${orderLineLabel(line)}`,
          );
          if (ok) setConfirming(false);
        }}
      >
        {failure}
      </ConfirmActionDialog>
      {mutation.stepUpDialog}
    </>
  );
}
