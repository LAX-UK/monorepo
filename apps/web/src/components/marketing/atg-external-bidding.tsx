import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import { type AtgLotResult, type AtgPanelLot, atgLotResultIn } from "@/lib/catalog/atg-lot-result";
import {
  ATG_ESTIMATE_LABEL,
  ATG_STARTING_BID_LABEL,
  type AtgPanelCopy,
  atgPanelCopy,
} from "@/lib/catalog/atg-public-copy";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { formatWholeMoney, resolveLotCurrency } from "@/lib/format-currency";
import type { Sale } from "@auction/types";
import { Button } from "@auction/ui/components/button";
import { isAtgOwnedCatalogSale } from "@auction/validators";
import { ExternalLinkIcon } from "lucide-react";

type SaleFields = Pick<
  Sale,
  | "status"
  | "sellingPlatform"
  | "atgAuctionState"
  | "atgDistribution"
  | "atgBiddingClosed"
  | "atgLotCount"
  | "atgSoldLotCount"
  | "startTime"
  | "endTime"
>;

type Props = {
  sale: SaleFields;
  /** Lot pages: shorter copy, the lot's own figures and its result once bidding has ended. */
  lot?: AtgPanelLot;
  /** The moment the phase is read at; tests pin it. */
  now?: Date;
};

function LotFigures({ lot, result }: { lot: AtgPanelLot; result: AtgLotResult }) {
  if (result.kind !== "open") return null;
  return (
    <div className="space-y-1">
      <p className="text-xs text-on-surface-variant">{ATG_STARTING_BID_LABEL}</p>
      <p className="font-display text-lg font-semibold text-on-surface">
        {formatWholeMoney(lot.startingPrice, resolveLotCurrency(lot))}
      </p>
      {lot.estimateLine ? (
        <p className="text-sm text-on-surface-variant">
          {ATG_ESTIMATE_LABEL} {lot.estimateLine}
        </p>
      ) : null}
    </div>
  );
}

function PanelAction({ copy }: { copy: AtgPanelCopy }) {
  if (!copy.button) return null;
  return (
    <Button
      asChild
      className="w-full sm:w-auto"
      variant={copy.emphasis === "primary" ? "default" : "outline"}
    >
      <a href={atgWhiteLabelUrl().toString()} target="_blank" rel="noopener noreferrer">
        {copy.button}
        <ExternalLinkIcon className="ml-2 size-4" aria-hidden />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </Button>
  );
}

/** Read-only lax.bid catalogue: bidding and registration happen on LAX Auctions. */
export function AtgExternalBiddingPanel({ sale, lot, now = new Date() }: Props) {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const result = lot ? atgLotResultIn(lot, phase === "ended") : null;
  const copy = atgPanelCopy(
    phase,
    sale,
    now,
    lot && result ? { result, hammerText: atgHammerText(result, lot) } : undefined,
  );

  return (
    <section
      className="space-y-3 rounded-lg border border-border-hairline bg-surface-container-low px-4 py-4"
      aria-label={copy.ariaLabel}
    >
      {lot ? null : <p className="font-label text-xs text-on-surface-variant">{copy.label}</p>}
      {lot && result ? <LotFigures lot={lot} result={result} /> : null}
      {copy.title ? (
        <p className="font-display text-base font-semibold text-on-surface">{copy.title}</p>
      ) : null}
      <p className="text-sm text-on-surface">{copy.text}</p>
      <PanelAction copy={copy} />
    </section>
  );
}

export function isAtgReadOnlyCatalogSale(
  sale: Pick<Sale, "status" | "sellingPlatform" | "atgDistribution"> | null | undefined,
): boolean {
  return sale != null && isAtgOwnedCatalogSale(sale);
}
