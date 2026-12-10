import { AtgHowItWorks } from "@/components/marketing/atg-how-it-works";
import {
  PanelChargesNote,
  PanelGoingNote,
  PanelPartnerLink,
  PanelSaleroomLink,
} from "@/components/marketing/atg-panel-extras";
import { OutboundMark } from "@/components/marketing/outbound-mark";
import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { type AtgChargesNote, atgChargesNote } from "@/lib/catalog/atg-charges-note";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import type { AtgPanelLot } from "@/lib/catalog/atg-lot-result";
import {
  ATG_ESTIMATE_LABEL,
  ATG_HOW_IT_WORKS_LABEL,
  ATG_STARTING_BID_LABEL,
  type AtgPanelCopy,
  atgNeutralLotCopy,
  atgPanelCopy,
} from "@/lib/catalog/atg-public-copy";
import { formatWholeMoney, lotChargeCurrency } from "@/lib/format-currency";
import { buyEnquiryHref, lotEnquiryAbout } from "@/lib/private-sales/enquiry-link";
import type { Sale } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import NextLink from "next/link";
import type { ReactNode } from "react";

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
> &
  Partial<Pick<Sale, "atgBuyerPremiumRate" | "atgSaleroomUrl">>;

/** What sits around the main button: the charges, and the other places to go. */
type PanelExtras = {
  charges: AtgChargesNote | null;
  /** The main button's address: the sale's page on the partner's site, or its home when none is set. */
  bidHref: string;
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

function PanelAction({ copy, href }: { copy: AtgPanelCopy; href: string }) {
  if (!copy.button) return null;
  return (
    <ButtonLink
      className="w-full sm:w-auto"
      variant={copy.emphasis === "primary" ? "primary" : "secondary"}
      href={href}
    >
      {copy.button}
      <OutboundMark />
    </ButtonLink>
  );
}

/** How bidding works and the same sale on the-saleroom: the quiet links under the main button. */
function PanelLinks({ copy, extras }: { copy: AtgPanelCopy; extras: PanelExtras }) {
  const howItWorks = copy.explainer;
  if (!howItWorks && !extras.saleroomUrl) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {howItWorks ? <AtgHowItWorks label={ATG_HOW_IT_WORKS_LABEL} /> : null}
      {extras.saleroomUrl ? <PanelSaleroomLink href={extras.saleroomUrl} /> : null}
    </div>
  );
}

/**
 * The panel's actions. Normally one button to the partner's site, the line saying where it goes,
 * then the quiet links. A lot that did not sell leads with the private enquiry (outlined), and the
 * result on the partner's site drops to a text link.
 */
function PanelActions({ copy, extras }: { copy: AtgPanelCopy; extras: PanelExtras }) {
  if (!copy.button && !copy.enquiryButton) return null;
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
        {copy.button ? <PanelPartnerLink href={extras.bidHref} label={copy.button} /> : null}
        <PanelLinks copy={copy} extras={extras} />
      </div>
    );
  }
  if (!copy.button) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex w-full flex-col items-start gap-2">
        <PanelAction copy={copy} href={extras.bidHref} />
        {copy.note ? <PanelGoingNote text={copy.note} /> : null}
      </div>
      <PanelLinks copy={copy} extras={extras} />
    </div>
  );
}

/** The one card both pages draw: the kit's 12px card, lax-surface with the kit hairline. */
function PanelCard({ ariaLabel, children }: { ariaLabel: string; children: ReactNode }) {
  return (
    <section
      className="rounded-lax-card border border-lax-line bg-lax-surface p-5"
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}

/**
 * The panel's words and actions, the same on both pages. The lot page puts its figures above
 * (`withFigures`); the sale page heads the card with the label and may carry a detail line.
 */
function PanelBody({
  copy,
  extras,
  withFigures = false,
  hideTitle = false,
}: { copy: AtgPanelCopy; extras: PanelExtras; withFigures?: boolean; hideTitle?: boolean }) {
  const title = copy.title && !hideTitle ? copy.title : null;
  return (
    <div className="space-y-3">
      {withFigures ? null : (
        <p className="m-0 text-lax-13 leading-5 text-lax-muted">{copy.label}</p>
      )}
      {title ? <p className="m-0 text-lax-16 leading-6 font-medium text-lax-fg">{title}</p> : null}
      {copy.detail && !withFigures ? (
        <p className="m-0 text-lax-14 leading-5 font-medium text-lax-fg">{copy.detail}</p>
      ) : null}
      <p className="m-0 text-lax-14 leading-5 text-lax-fg">{copy.text}</p>
      {extras.charges ? <PanelChargesNote note={extras.charges} /> : null}
      {copy.button || copy.enquiryButton ? (
        <div className="pt-1">
          <PanelActions copy={copy} extras={extras} />
        </div>
      ) : null}
    </div>
  );
}

/** The sale page's panel: the shared card, headed by its label. */
function SalePanel({ copy, extras }: { copy: AtgPanelCopy; extras: PanelExtras }) {
  return (
    <PanelCard ariaLabel={copy.ariaLabel}>
      <PanelBody copy={copy} extras={extras} />
    </PanelCard>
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
 * The lot page's panel: the shared card with the lot's figures on top. The catalogue's starting
 * bid and estimate stay in every state; they are not bids.
 */
function LotPanel({
  copy,
  lot,
  extras,
}: { copy: AtgPanelCopy; lot: AtgPanelLot; extras: PanelExtras }) {
  const { lead, rest } = lotFigures(lot, atgHammerText(lot.result, lot));
  return (
    <PanelCard ariaLabel={copy.ariaLabel}>
      <span className="block text-lax-13 leading-5 text-lax-muted">{lead.label}</span>
      <span className="mt-0.5 block text-lax-28 leading-9 font-semibold tracking-tight tabular-nums text-lax-fg">
        {lead.value}
      </span>
      {rest.map((figure) => (
        <span key={figure.label} className="mt-0.5 block text-lax-13 leading-5 text-lax-muted">
          {figure.label} {figure.value}
        </span>
      ))}
      <div className="mt-4">
        <PanelBody copy={copy} extras={extras} withFigures hideTitle={lot.result.kind === "sold"} />
      </div>
    </PanelCard>
  );
}

/** Read-only lax.bid catalogue: bidding and registration happen on the partner's site. */
export function AtgExternalBiddingPanel({ sale, lot, now = new Date() }: Props) {
  if (!sale) {
    return lot ? (
      <LotPanel
        lot={lot}
        extras={{
          charges: null,
          bidHref: atgBidHref(undefined),
          saleroomUrl: null,
          enquiryHref: enquiryHrefOf(lot),
        }}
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
    bidHref: atgBidHref(sale),
    saleroomUrl: sale.atgSaleroomUrl ?? null,
    enquiryHref: lot ? enquiryHrefOf(lot) : null,
  };
  return lot ? (
    <LotPanel copy={copy} lot={lot} extras={extras} />
  ) : (
    <SalePanel copy={copy} extras={extras} />
  );
}
