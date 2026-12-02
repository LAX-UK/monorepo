"use client";

import { LotFactGrid } from "@/components/lot-page/lot-fact-grid";
import type { LotPageView } from "@/lib/lot-page/build-lot-page-view";
import type { LotInfoRow } from "@/lib/lot-page/lot-time-rows";
import type { LotQuickLookVM } from "./types";

const CARD_CLASS = "rounded-lax-card border border-lax-line bg-lax-surface p-4";

function textRow(label: string, value: string): LotInfoRow {
  return { label, value, sub: null, tone: "calm", clock: false };
}

type Headline = { label: string; amountText: string | null; subLine: string | null };

/** The headline and facts from the lot page's price block, when the source gave raw figures. */
function fromFacts(view: LotPageView): { headline: Headline; rows: LotInfoRow[] } {
  const { label, amountText, subLine } = view.price;
  return { headline: { label, amountText, subLine }, rows: view.rows };
}

/**
 * When a source printed its own text and gave no figures: the bid (or else the estimate) leads,
 * and the rest sit in the same label and value grid. The clock row still comes from the page.
 */
function fromText(
  vm: LotQuickLookVM,
  view: LotPageView | null,
): { headline: Headline | null; rows: LotInfoRow[] } {
  const clocks = view?.rows.filter((row) => row.clock) ?? [];
  const hasBid = Boolean(vm.currentBidLabel && vm.currentBidValue);
  const hasEstimate = Boolean(vm.estimateLabel && vm.estimateValue);
  const lead: Headline | null = hasBid
    ? { label: vm.currentBidLabel ?? "", amountText: vm.currentBidValue ?? null, subLine: null }
    : hasEstimate
      ? { label: vm.estimateLabel ?? "", amountText: vm.estimateValue ?? null, subLine: null }
      : null;
  const rows: LotInfoRow[] = [];
  if (hasBid && hasEstimate) rows.push(textRow(vm.estimateLabel ?? "", vm.estimateValue ?? ""));
  if (vm.status === "active" && vm.minNextBidLabel && vm.minNextBidValue) {
    rows.push(textRow(vm.minNextBidLabel, vm.minNextBidValue));
  }
  return { headline: lead, rows: [...rows, ...clocks] };
}

/**
 * The price block, in the lot page's structure: one headline figure with its fact line, then a
 * label and value grid for the estimate, the next bid and the clock, all inside one card. The
 * words and states (sold, not sold, withdrawn, in the room) come from the lot page's presenter.
 */
export function QuickLookPriceBlock({
  vm,
  view,
}: {
  vm: LotQuickLookVM;
  view: LotPageView | null;
}) {
  if (view?.withdrawn) {
    return (
      <section aria-label="Price and bidding" className={CARD_CLASS}>
        <span className="block text-lax-13 leading-5 text-lax-muted">{view.badge.label}</span>
        <p className="m-0 mt-1 text-lax-18 leading-6 font-medium text-lax-fg">
          {view.price.subLine ?? "This lot is no longer in the sale"}
        </p>
      </section>
    );
  }

  const { headline, rows } = vm.price && view ? fromFacts(view) : fromText(vm, view);
  if (!headline && rows.length === 0) return null;

  return (
    <section aria-label="Price and bidding" className={CARD_CLASS}>
      {headline ? (
        <>
          <span className="block text-lax-13 leading-5 text-lax-muted">{headline.label}</span>
          {headline.amountText ? (
            <span className="mt-0.5 block text-lax-28 leading-9 font-semibold tracking-tight tabular-nums text-lax-fg">
              {headline.amountText}
            </span>
          ) : null}
          {headline.subLine ? (
            <span className="mt-0.5 block text-lax-13 leading-5 text-lax-muted">
              {headline.subLine}
            </span>
          ) : null}
        </>
      ) : null}
      <LotFactGrid rows={rows} />
    </section>
  );
}
