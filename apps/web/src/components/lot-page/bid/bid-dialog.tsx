"use client";

import { BidDialogNotice } from "@/components/lot-page/bid/bid-dialog-notice";
import { BidMaximumField } from "@/components/lot-page/bid/bid-maximum-field";
import { useAnnounce } from "@/components/lot-page/lot-announcer";
import type { BidDialogConfirm, BidDialogSummary } from "@/lib/lot-page/bid-dialog/bid-dialog-view";
import {
  type BidDialogController,
  type PlacedBidResult,
  type UseBidDialogInput,
  useBidDialog,
} from "@/lib/lot-page/bid-dialog/use-bid-dialog";
import type { BidDialogCheck, BidMode } from "@auction/domain";
import { Button } from "@auction/ui/lax/button";
import { Dialog, DialogClose } from "@auction/ui/lax/dialog";
import { Notice } from "@auction/ui/lax/notice";
import { PresetCards } from "@auction/ui/lax/preset-cards";
import { Check } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef } from "react";

export type LotBidDialogProps = Omit<UseBidDialogInput, "start" | "onPlaced"> & {
  open: boolean;
  /** Changes each time the dialog is opened, so every opening starts from the lot as it is now. */
  session: number;
  start: BidMode;
  onOpenChange: (open: boolean) => void;
  onPlaced: (result: PlacedBidResult) => void;
  /** Where an unregistered bidder goes to register; `null` when there is no registration page. */
  registerHref: string | null;
  /** Where focus goes on closing if the button that opened the dialog has been replaced. */
  returnFocusFallback?: () => HTMLElement | null;
};

/**
 * The second yes for an amount far above what the lot is expected to make: why it is being asked,
 * what saying yes means, and nothing else. The buttons are the dialog's footer. Focus lands on the
 * step's title whenever a check opens or is asked again, so a screen reader hears it and a double
 * press does not confirm. The same words go through the page's live region.
 */
function CheckStep({ check }: { check: BidDialogCheck }) {
  const ref = useRef<HTMLFieldSetElement | null>(null);
  const bodyId = useId();
  const announce = useAnnounce();
  const announcement = [check.title, check.expiredLine, check.body, check.consequence]
    .filter(Boolean)
    .join(" ");
  // The parent keys this step on the check, so a re-ask is a new step with a new focus and voice.
  // biome-ignore lint/correctness/useExhaustiveDependencies: said and focused once per step.
  useEffect(() => {
    const title = ref.current?.querySelector<HTMLElement>("h3");
    title?.setAttribute("tabindex", "-1");
    title?.focus();
    announce(announcement);
  }, []);
  return (
    <fieldset
      ref={ref}
      aria-label={check.title}
      aria-describedby={bodyId}
      className="m-0 min-w-0 border-0 p-0 [&_h3]:rounded-lax-card [&_h3]:outline-none [&_h3:focus-visible]:outline-2 [&_h3:focus-visible]:outline-offset-2 [&_h3:focus-visible]:outline-lax-focus"
    >
      <Notice
        tone="warning"
        titleAs="h3"
        title={
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span>{check.title}</span>
            <span className="tabular-nums">{check.amountLabel}</span>
          </span>
        }
      >
        <div id={bodyId}>
          {check.expiredLine ? <p className="m-0 mb-1.5 font-medium">{check.expiredLine}</p> : null}
          <p className="m-0 tabular-nums">{check.body}</p>
          <p className="m-0 mt-1.5 tabular-nums">{check.consequence}</p>
        </div>
      </Notice>
    </fieldset>
  );
}

function SummaryBlock({ summary }: { summary: BidDialogSummary }) {
  return (
    <div className="grid gap-1.5 rounded-lax-card bg-lax-sunken px-4 py-3 text-lax-13 leading-5">
      <dl className="m-0 grid gap-1.5">
        {summary.rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4">
            <dt className="text-lax-muted">{row.label}</dt>
            <dd className="m-0 tabular-nums text-lax-fg">{row.value}</dd>
          </div>
        ))}
        <div className="mt-0.5 flex justify-between gap-4 border-t border-lax-line pt-2 text-lax-14 font-semibold">
          <dt className="text-lax-fg">{summary.total.label}</dt>
          <dd className="m-0 tabular-nums text-lax-fg">{summary.total.value}</dd>
        </div>
      </dl>
      <p className="m-0 text-lax-12 leading-4 text-lax-muted">{summary.fine}</p>
    </div>
  );
}

/** One row per kind of confirm, so a new state of the button is a new row. */
const CONFIRM_BUTTON: Readonly<{
  [K in BidDialogConfirm["kind"]]: (
    confirm: Extract<BidDialogConfirm, { kind: K }>,
    props: { onConfirm: () => void; describedBy: string | undefined },
  ) => ReactNode;
}> = {
  none: () => null,
  ready: (confirm, { onConfirm, describedBy }) => (
    <Button variant="primary" size="md" onClick={onConfirm} aria-describedby={describedBy}>
      {confirm.label}
    </Button>
  ),
  retry: (confirm, { onConfirm, describedBy }) => (
    <Button variant="primary" size="md" onClick={onConfirm} aria-describedby={describedBy}>
      {confirm.label}
    </Button>
  ),
  submitting: (confirm) => (
    <Button variant="primary" size="md" loading>
      {confirm.label}
    </Button>
  ),
  // Fades in over the enter token (lot-feedback.css); nothing about the footer's size changes.
  placed: (confirm) => (
    <Button variant="primary" size="md" icon={<Check aria-hidden />} disabled data-bid-placed>
      {confirm.label}
    </Button>
  ),
  disabled: (confirm, { describedBy }) => (
    <Button
      variant="primary"
      size="md"
      disabledReason={confirm.reason}
      aria-describedby={describedBy}
    >
      {confirm.label}
    </Button>
  ),
};

function ConfirmButton({
  confirm,
  onConfirm,
  describedBy,
}: {
  confirm: BidDialogConfirm;
  onConfirm: () => void;
  describedBy: string | undefined;
}) {
  const build = CONFIRM_BUTTON[confirm.kind] as (
    confirm: BidDialogConfirm,
    props: { onConfirm: () => void; describedBy: string | undefined },
  ) => ReactNode;
  return build(confirm, { onConfirm, describedBy });
}

/** The body and the footer of one opening of the dialog. */
function BidDialogSession({
  open,
  onOpenChange,
  registerHref,
  returnFocusFallback,
  start,
  onPlaced,
  ...input
}: Omit<LotBidDialogProps, "session">) {
  const noticeId = useId();
  const focusRef = useRef<HTMLElement | null>(null);
  /** The amount field, where "Change amount" returns focus; the option picker when there is none. */
  const amountRef = useRef<HTMLElement | null>(null);
  const focusAmount = () =>
    requestAnimationFrame(() => (amountRef.current ?? focusRef.current)?.focus());
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const controller: BidDialogController = useBidDialog({ ...input, start, onPlaced });
  const { view } = controller;

  // When the only thing left to do is close (bidding ended), focus rests on Close.
  const confirmGone = view.confirm.kind === "none";
  useEffect(() => {
    if (confirmGone) cancelRef.current?.focus();
  }, [confirmGone]);

  const busy = controller.submitting;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A bid on its way cannot be abandoned from the dialog.
        if (!next && busy) return;
        onOpenChange(next);
      }}
      title={view.title}
      description={view.description}
      initialFocusRef={focusRef}
      footerLayout="stacked"
      {...(returnFocusFallback ? { returnFocusFallback } : {})}
      footer={
        <>
          {view.cancelKind === "change_amount" ? (
            // Back to the amount, not out of the dialog.
            <Button
              ref={cancelRef}
              variant="secondary"
              size="md"
              disabled={busy}
              onClick={() => {
                controller.changeAmount();
                focusAmount();
              }}
            >
              {view.cancelLabel}
            </Button>
          ) : (
            <DialogClose asChild>
              <Button ref={cancelRef} variant="secondary" size="md" disabled={busy}>
                {view.cancelLabel}
              </Button>
            </DialogClose>
          )}
          <ConfirmButton
            confirm={view.confirm}
            onConfirm={controller.confirm}
            describedBy={view.notice ? noticeId : undefined}
          />
        </>
      }
    >
      <div className="grid gap-4 pt-1">
        {view.notice ? (
          <BidDialogNotice
            id={noticeId}
            notice={view.notice}
            format={input.format}
            registerHref={registerHref}
            onUseAmount={controller.applyAmount}
            onChangeAmount={() => {
              controller.dismissNotice();
              focusAmount();
            }}
          />
        ) : null}
        {view.accountNote ? (
          <Notice tone="info" title={view.accountNote.title}>
            {view.accountNote.detail}
          </Notice>
        ) : null}
        {view.options ? (
          <PresetCards
            label="Bid type"
            columns={1}
            compact
            value={controller.mode}
            checkedRef={focusRef as React.Ref<HTMLButtonElement>}
            onValueChange={controller.chooseMode}
            options={view.options.map((option) => ({
              value: option.value,
              label: option.label,
              description: option.description,
            }))}
          />
        ) : (
          <p className="m-0 text-lax-13 leading-5 text-lax-muted">{view.maximumNote}</p>
        )}
        {view.maximum ? (
          <div
            ref={(node) => {
              // With no choice of bid type, focus opens on the maximum itself.
              const field = node?.querySelector<HTMLElement>("select, input") ?? null;
              amountRef.current = field;
              if (!view.options) focusRef.current = field;
            }}
          >
            <BidMaximumField
              maximum={view.maximum}
              busy={busy}
              onChoose={controller.chooseMaximum}
              onEntry={controller.chooseEntry}
              onType={controller.typeMaximum}
            />
          </div>
        ) : null}
        {view.check ? <CheckStep key={view.check.identity} check={view.check} /> : null}
        {view.summary ? <SummaryBlock summary={view.summary} /> : null}
        {view.confirm.kind !== "none" ? (
          <p className="m-0 -mt-1 text-lax-12 leading-4 text-lax-muted">
            By bidding you agree to the{" "}
            <Link href="/terms" className="text-lax-fg underline underline-offset-2">
              conditions of business
            </Link>
            .
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * The one place to bid: a dialog on a computer and a sheet on a phone, with the two ways to bid,
 * the summary of what winning costs and an honest answer to every refusal. Each opening starts
 * from the lot as it is then; the amount never changes without the bidder seeing it.
 */
export function LotBidDialog({ session, ...props }: LotBidDialogProps) {
  return <BidDialogSession key={session} {...props} />;
}
