import {
  PanelChargesNote,
  PanelExternalTextLink,
  type PanelLook,
  PanelSaleroomLink,
} from "@/components/marketing/atg-panel-extras";
import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { type AtgChargesNote, atgChargesNote } from "@/lib/catalog/atg-charges-note";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import {
  ATG_ESTIMATE_LABEL,
  ATG_STARTING_BID_LABEL,
  type AtgPanelCopy,
  atgNeutralLotCopy,
  atgPanelCopy,
} from "@/lib/catalog/atg-public-copy";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import { formatWholeMoney, lotChargeCurrency } from "@/lib/format-currency";
import { buyEnquiryHref, lotEnquiryAbout } from "@/lib/private-sales/enquiry-link";
import type { Sale } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { ExternalLinkIcon } from "lucide-react";
import NextLink from "next/link";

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
> &
  Partial<Pick<Sale, "atgBuyerPremiumRate" | "atgSaleroomUrl">>;

/** What sits around the main button: the charges, and the other places to go. */
type PanelExtras = {
  charges: AtgChargesNote | null;
  saleroomUrl: string | null;
  /** Where "Make an enquiry" goes; set only for a lot that did not sell. */
  enquiryHref: string | null;
};

/** A lot that did not sell links to the buying enquiry with the lot named. */
function enquiryHrefOf(lot: AtgPanelLot): string {
  return buyEnquiryHref(lotEnquiryAbout(lot));
}

type Props = {
  /** Absent when the lot's sale did not load: the panel then shows the lot's neutral words. */
  sale?: SaleFields | undefined;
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

/**
 * The panel's actions. Normally one button to LAX Auctions, then "Also on the-saleroom" when staff
 * added that address. A lot that did not sell leads with the private enquiry (outlined), and the
 * result on LAX Auctions drops to a text link.
 */
function PanelActions({
  copy,
  extras,
  look,
}: { copy: AtgPanelCopy; extras: PanelExtras; look: PanelLook }) {
  if (!copy.button && !copy.enquiryButton) return null;
  const saleroom = extras.saleroomUrl ? (
    <PanelSaleroomLink href={extras.saleroomUrl} look={look} />
  ) : null;
  if (copy.enquiryButton && extras.enquiryHref) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ButtonLink
          className="w-full sm:w-auto"
          variant="secondary"
          Link={NextLink}
          href={extras.enquiryHref}
        >
          {copy.enquiryButton}
        </ButtonLink>
        {copy.button ? (
          <PanelExternalTextLink
            href={atgWhiteLabelUrl().toString()}
            label={copy.button}
            look={look}
          />
        ) : null}
        {saleroom}
      </div>
    );
  }
  if (!copy.button) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <PanelAction copy={copy} />
      {saleroom}
    </div>
  );
}

/** The sale page's panel, in the marketing page's own tokens. */
function SalePanel({ copy, extras }: { copy: AtgPanelCopy; extras: PanelExtras }) {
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
      {extras.charges ? <PanelChargesNote note={extras.charges} look="sale" /> : null}
      <PanelActions copy={copy} extras={extras} look="sale" />
    </section>
  );
}

type Figure = { label: string; value: string };

/**
 * The figures a lot panel shows: one leading, the rest small beneath. While the lot is open the
 * starting bid leads. Once it has closed (sold, not sold, or awaiting its result) the estimate
 * leads, with the starting bid as a small line; a sold lot leads with its hammer.
 */
function lotFigures(lot: AtgPanelLot, hammer: string | null): { lead: Figure; rest: Figure[] } {
  const currency = lotChargeCurrency(lot);
  const starting = {
    label: ATG_STARTING_BID_LABEL,
    value: formatWholeMoney(lot.startingPrice, currency),
  };
  const estimate = lot.estimateLine ? { label: ATG_ESTIMATE_LABEL, value: lot.estimateLine } : null;
  if (hammer) {
    return {
      lead: { label: "Hammer price", value: hammer },
      rest: [...(estimate ? [estimate] : []), starting],
    };
  }
  if (lot.result.kind === "open") return { lead: starting, rest: estimate ? [estimate] : [] };
  return estimate ? { lead: estimate, rest: [starting] } : { lead: starting, rest: [] };
}

/**
 * The lot page's panel, in the lot template's own tokens and type scale (the price block it
 * replaces). The catalogue's starting bid and estimate stay in every state; they are not bids.
 */
function LotPanel({
  copy,
  lot,
  extras,
}: { copy: AtgPanelCopy; lot: AtgPanelLot; extras: PanelExtras }) {
  const { lead, rest } = lotFigures(lot, atgHammerText(lot.result, lot));
  return (
    <section
      className="rounded-lax-card border border-lax-line bg-lax-surface p-5"
      aria-label={copy.ariaLabel}
    >
      <span className="block text-lax-13 leading-5 text-lax-muted">{lead.label}</span>
      <span className="mt-0.5 block text-lax-28 leading-9 font-semibold tracking-tight tabular-nums text-lax-fg">
        {lead.value}
      </span>
      {rest.map((figure) => (
        <span key={figure.label} className="mt-0.5 block text-lax-13 leading-5 text-lax-muted">
          {figure.label} {figure.value}
        </span>
      ))}
      {copy.title && lot.result.kind !== "sold" ? (
        <p className="m-0 mt-4 text-lax-16 leading-6 font-medium text-lax-fg">{copy.title}</p>
      ) : null}
      <p className="m-0 mt-3 text-lax-14 leading-5 text-lax-fg">{copy.text}</p>
      {extras.charges ? (
        <div className="mt-3">
          <PanelChargesNote note={extras.charges} look="lot" />
        </div>
      ) : null}
      {copy.button || copy.enquiryButton ? (
        <div className="mt-4">
          <PanelActions copy={copy} extras={extras} look="lot" />
        </div>
      ) : null}
    </section>
  );
}

/** Read-only lax.bid catalogue: bidding and registration happen on LAX Auctions. */
export function AtgExternalBiddingPanel({ sale, lot, now = new Date() }: Props) {
  if (!sale) {
    return lot ? (
      <LotPanel
        lot={lot}
        extras={{ charges: null, saleroomUrl: null, enquiryHref: enquiryHrefOf(lot) }}
        copy={atgNeutralLotCopy(
          { result: lot.result, hammerText: atgHammerText(lot.result, lot), endTime: lot.endTime },
          now,
        )}
      />
    ) : null;
  }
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
  const extras: PanelExtras = {
    charges: atgChargesNote(sale, phase, lot?.result),
    saleroomUrl: sale.atgSaleroomUrl ?? null,
    enquiryHref: lot ? enquiryHrefOf(lot) : null,
  };
  return lot ? (
    <LotPanel copy={copy} lot={lot} extras={extras} />
  ) : (
    <SalePanel copy={copy} extras={extras} />
  );
}
