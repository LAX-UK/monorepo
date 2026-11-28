import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import {
  ATG_ESTIMATE_LABEL,
  ATG_STARTING_BID_LABEL,
  type AtgPanelCopy,
  LAX_AUCTIONS,
  atgPanelCopy,
} from "@/lib/catalog/atg-public-copy";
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
  | "atgWhiteLabelUrl"
>;

type Props = {
  sale: SaleFields;
  /** Lot pages: shorter copy, the lot's own figures and its result. */
  lot?: AtgPanelLot;
  /** The moment the phase is read at; tests pin it. */
  now?: Date;
};

function PanelAction({ copy, href }: { copy: AtgPanelCopy; href: string }) {
  if (!copy.button) return null;
  return (
    <Button
      asChild
      className="w-full sm:w-auto"
      variant={copy.emphasis === "primary" ? "default" : "outline"}
    >
      <a href={href} target="_blank" rel="noopener noreferrer">
        {copy.button}
        <ExternalLinkIcon className="ml-2 size-4" aria-hidden />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </Button>
  );
}

const PANEL_CLASS =
  "space-y-3 rounded-lg border border-border-hairline bg-surface-container-low px-4 py-4";

/** The sale page's panel. */
function SalePanel({ copy, href }: { copy: AtgPanelCopy; href: string }) {
  return (
    <section className={PANEL_CLASS} aria-label={copy.ariaLabel}>
      <p className="font-label text-xs text-on-surface-variant">{copy.label}</p>
      {copy.title ? (
        <p className="font-display text-base font-semibold text-on-surface">{copy.title}</p>
      ) : null}
      {copy.detail ? <p className="text-sm font-medium text-on-surface">{copy.detail}</p> : null}
      <p className="text-sm text-on-surface">{copy.text}</p>
      <PanelAction copy={copy} href={href} />
    </section>
  );
}

/** One catalogue figure: a headline, or a small secondary line. */
function Figure({
  label,
  value,
  lead,
}: {
  label: string;
  value: string;
  lead: boolean;
}) {
  return lead ? (
    <>
      <p className="text-xs text-on-surface-variant">{label}</p>
      <p className="font-display text-lg font-semibold text-on-surface">{value}</p>
    </>
  ) : (
    <p className="text-sm text-on-surface-variant">
      {label} {value}
    </p>
  );
}

/**
 * The catalogue figures of a lot, in the order they lead. They are not bids, so they stay in every
 * state: while the lot is open the starting bid leads; once it is closed, sold or not sold the
 * estimate leads and the starting bid steps back to a small line. A sold lot leads with its hammer.
 */
function lotFigures(lot: AtgPanelLot, hammer: string | null) {
  const startingBid = formatWholeMoney(lot.startingPrice, resolveLotCurrency(lot));
  const figures: { key: string; label: string; value: string }[] = [];
  const finished = lot.result.kind !== "open";
  if (hammer) figures.push({ key: "hammer", label: "Hammer price", value: hammer });
  if (!finished) figures.push({ key: "start", label: ATG_STARTING_BID_LABEL, value: startingBid });
  if (lot.estimateLine) {
    figures.push({ key: "estimate", label: ATG_ESTIMATE_LABEL, value: lot.estimateLine });
  }
  if (finished) figures.push({ key: "start", label: ATG_STARTING_BID_LABEL, value: startingBid });
  return figures;
}

/** The lot page's panel: the lot's figures, then its state in words. */
function LotPanel({ copy, lot, href }: { copy: AtgPanelCopy; lot: AtgPanelLot; href: string }) {
  const hammer = atgHammerText(lot.result, lot);
  const figures = lotFigures(lot, hammer);
  return (
    <section className={PANEL_CLASS} aria-label={copy.ariaLabel}>
      <div className="space-y-1">
        {figures.map((f, i) => (
          <Figure key={f.key} label={f.label} value={f.value} lead={i === 0} />
        ))}
      </div>
      {copy.title && !hammer ? (
        <p className="font-display text-base font-semibold text-on-surface">{copy.title}</p>
      ) : null}
      <p className="text-sm text-on-surface">{copy.text}</p>
      <PanelAction copy={copy} href={href} />
    </section>
  );
}

/**
 * The panel of a lot known to be run on ATG when its sale could not be read: no figures and no
 * phase, only where it is bid on. LAX bidding is never offered in its place.
 */
export function AtgNeutralLotPanel() {
  return (
    <section className={PANEL_CLASS} aria-label={`Bidding on ${LAX_AUCTIONS}`}>
      <p className="font-display text-base font-semibold text-on-surface">
        Bidding on {LAX_AUCTIONS}
      </p>
      <p className="text-sm text-on-surface">
        This lot is bid on at {LAX_AUCTIONS}. Sign in with your LAX account there.
      </p>
      <Button asChild className="w-full sm:w-auto">
        <a href={atgBidHref()} target="_blank" rel="noopener noreferrer">
          Open {LAX_AUCTIONS}
          <ExternalLinkIcon className="ml-2 size-4" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </Button>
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
  // A lot's page on LAX Auctions is not known from ATG's data, so its button opens the sale's page.
  const href = atgBidHref(sale);
  return lot ? (
    <LotPanel copy={copy} lot={lot} href={href} />
  ) : (
    <SalePanel copy={copy} href={href} />
  );
}

export function isAtgReadOnlyCatalogSale(
  sale: Pick<Sale, "status" | "sellingPlatform" | "atgDistribution"> | null | undefined,
): boolean {
  return sale != null && isAtgOwnedCatalogSale(sale);
}
