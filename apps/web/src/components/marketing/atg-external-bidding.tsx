import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import {
  ATG_ESTIMATE_LABEL,
  ATG_STARTING_BID_LABEL,
  type AtgPanelCopy,
  atgPanelCopy,
} from "@/lib/catalog/atg-public-copy";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { formatWholeMoney, lotChargeCurrency } from "@/lib/format-currency";
import type { Sale } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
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
  /** Lot pages: shorter copy, the lot's own figures and its result. */
  lot?: AtgPanelLot;
  /** The moment the phase is read at; tests pin it. */
  now?: Date;
};

function PanelAction({ copy }: { copy: AtgPanelCopy }) {
  if (!copy.button) return null;
  return (
    <ButtonLink
      className="w-full sm:w-auto"
      variant={copy.emphasis === "primary" ? "primary" : "secondary"}
      href={atgWhiteLabelUrl().toString()}
      target="_blank"
      rel="noopener noreferrer"
    >
      {copy.button}
      <ExternalLinkIcon className="ml-2 size-4" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </ButtonLink>
  );
}

/** The sale page's panel, in the marketing page's own tokens. */
function SalePanel({ copy }: { copy: AtgPanelCopy }) {
  return (
    <section
      className="space-y-3 rounded-lg border border-border-hairline bg-surface-container-low px-4 py-4"
      aria-label={copy.ariaLabel}
    >
      <p className="font-label text-xs text-on-surface-variant">{copy.label}</p>
      {copy.title ? (
        <p className="font-display text-base font-semibold text-on-surface">{copy.title}</p>
      ) : null}
      {copy.detail ? <p className="text-sm font-medium text-on-surface">{copy.detail}</p> : null}
      <p className="text-sm text-on-surface">{copy.text}</p>
      <PanelAction copy={copy} />
    </section>
  );
}

/**
 * The lot page's panel, in the lot template's own tokens and type scale (the price block it
 * replaces). The catalogue's starting bid and estimate stay in every state; they are not bids.
 */
function LotPanel({ copy, lot }: { copy: AtgPanelCopy; lot: AtgPanelLot }) {
  const hammer = atgHammerText(lot.result, lot);
  return (
    <section
      className="rounded-lax-card border border-lax-line bg-lax-surface p-5"
      aria-label={copy.ariaLabel}
    >
      <span className="block text-lax-13 leading-5 text-lax-muted">
        {hammer ? "Hammer price" : ATG_STARTING_BID_LABEL}
      </span>
      <span className="mt-0.5 block text-lax-28 leading-9 font-semibold tracking-tight tabular-nums text-lax-fg">
        {hammer ?? formatWholeMoney(lot.startingPrice, lotChargeCurrency(lot))}
      </span>
      {hammer ? (
        <span className="mt-0.5 block text-lax-13 leading-5 text-lax-muted">
          {ATG_STARTING_BID_LABEL} {formatWholeMoney(lot.startingPrice, lotChargeCurrency(lot))}
        </span>
      ) : null}
      {lot.estimateLine ? (
        <span className="mt-0.5 block text-lax-13 leading-5 text-lax-muted">
          {ATG_ESTIMATE_LABEL} {lot.estimateLine}
        </span>
      ) : null}
      {copy.title && !hammer ? (
        <p className="m-0 mt-4 text-lax-16 leading-6 font-medium text-lax-fg">{copy.title}</p>
      ) : null}
      <p className="m-0 mt-3 text-lax-14 leading-5 text-lax-fg">{copy.text}</p>
      {copy.button ? (
        <div className="mt-4">
          <PanelAction copy={copy} />
        </div>
      ) : null}
    </section>
  );
}

/** Read-only lax.bid catalogue: bidding and registration happen on LAX Auctions. */
export function AtgExternalBiddingPanel({ sale, lot, now = new Date() }: Props) {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const copy = atgPanelCopy(
    phase,
    sale,
    now,
    lot
      ? { result: lot.result, hammerText: atgHammerText(lot.result, lot), endTime: lot.endTime }
      : undefined,
  );
  return lot ? <LotPanel copy={copy} lot={lot} /> : <SalePanel copy={copy} />;
}

export function isAtgReadOnlyCatalogSale(
  sale: Pick<Sale, "status" | "sellingPlatform" | "atgDistribution"> | null | undefined,
): boolean {
  return sale != null && isAtgOwnedCatalogSale(sale);
}
