import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { atgPanelCopy } from "@/lib/catalog/atg-public-copy";
import { atgWhiteLabelUrl } from "@/lib/catalog/atg-white-label";
import type { Sale } from "@auction/types";
import { Button } from "@auction/ui/components/button";
import { isAtgOwnedCatalogSale } from "@auction/validators";
import { ExternalLinkIcon } from "lucide-react";

type Props = {
  sale: Pick<
    Sale,
    "status" | "sellingPlatform" | "atgAuctionState" | "atgDistribution" | "startTime" | "endTime"
  >;
  /** Lot pages: shorter copy, plus the result once bidding has ended. */
  lot?: { sold: boolean | undefined };
  /** The moment the phase is read at; tests pin it. */
  now?: Date;
};

/** Read-only lax.bid catalogue: bidding and registration happen on LAX Auctions. */
export function AtgExternalBiddingPanel({ sale, lot, now = new Date() }: Props) {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const copy = atgPanelCopy(phase, sale, now, lot);
  const url = atgWhiteLabelUrl();

  return (
    <section
      className="space-y-3 rounded-lg border border-border-hairline bg-surface-container-low px-4 py-4"
      aria-label={copy.ariaLabel}
    >
      <p className="font-label text-xs uppercase tracking-wide text-on-surface-variant">
        {copy.label}
      </p>
      {copy.title ? (
        <p className="font-display text-base font-semibold text-on-surface">{copy.title}</p>
      ) : null}
      <p className="text-sm text-on-surface">{copy.text}</p>
      <Button
        asChild
        className="w-full sm:w-auto"
        variant={copy.emphasis === "primary" ? "default" : "outline"}
      >
        <a href={url.toString()} target="_blank" rel="noopener noreferrer">
          {copy.button}
          <ExternalLinkIcon className="ml-2 size-4" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </Button>
    </section>
  );
}

export function isAtgReadOnlyCatalogSale(
  sale: Pick<Sale, "status" | "sellingPlatform" | "atgDistribution"> | null | undefined,
): boolean {
  return sale != null && isAtgOwnedCatalogSale(sale);
}
