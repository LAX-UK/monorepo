import { BidHistoryInAccordion } from "@/components/sections/artwork/redesign/bid-history-in-accordion";
import { LotDetailsInline } from "@/components/sections/artwork/redesign/lot-details-inline";
import { getMinNextBidAmount } from "@/lib/bid/lot-min-bid";
import type { PublicUser } from "@/lib/data/contracts";
import type { LotDocumentPublicRow } from "@/lib/data/lot-documents-public";
import {
  BUYER_PREMIUM_CONDITIONS_HREF,
  CONDITIONS_OF_BUSINESS_LABEL,
} from "@/lib/lot/buyer-premium-copy";
import { lotBuyerPremiumCopy } from "@/lib/lot/buyer-premium-copy";
import { resolveLotReserveContext } from "@/lib/lot/reserve-presentation";
import {
  ARTWORK_PAGE_ACCORDION_IDS,
  type AccordionBlock,
  mapLotToAccordionBlocks,
} from "@/lib/marketing/artwork/artwork-view-models";
import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import type { Lot, PublicLotView, Sale } from "@auction/types";
import Link from "next/link";

/** Marketing accordion plus “Lot details” and “Bid history” (rich nodes).
 * Use from the artwork page (RSC); `BidHistoryInAccordion` is a client child.
 */
export function buildArtworkPageAccordionBlocks(args: {
  lot: Lot | PublicLotView;
  artist: PublicUser | null;
  documents?: LotDocumentPublicRow[];
  /** The lot's sale, so the premium shown is the one the lot charges. */
  premiumSale?: Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers"> | null;
}): AccordionBlock[] {
  const { lot, artist, documents = [] } = args;
  const premiumTerms = lotBuyerPremiumCopy(lot, args.premiumSale)?.terms ?? null;
  const minNext = getMinNextBidAmount(lot, lot.currentPrice).toFixed(2);
  const reserveContext = resolveLotReserveContext(lot, lot.currentPrice);
  const saleEndLocal = formatWhen(new Date(lot.endTime), LONDON_TIME_ZONE, new Date());

  const documentsBlock: AccordionBlock | null =
    documents.length === 0
      ? null
      : {
          id: ARTWORK_PAGE_ACCORDION_IDS.documents,
          title: "Documents",
          hidden: false,
          contentNode: (
            <ul className="list-none space-y-3">
              {documents.map((d) => (
                <li key={d.id} className="font-body text-sm">
                  <a
                    href={d.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-label text-xs font-medium text-link underline-offset-4 hover:underline"
                  >
                    {d.label?.trim() || d.kind.replaceAll("_", " ")}
                    <span className="sr-only"> (opens in new tab)</span>
                  </a>
                  <span className="ml-2 text-on-surface-variant">· {d.kind}</span>
                </li>
              ))}
            </ul>
          ),
        };

  const feesBlock: AccordionBlock = {
    id: ARTWORK_PAGE_ACCORDION_IDS.fees,
    title: "Fees & buyer's premium",
    hidden: false,
    contentNode: (
      <div className="space-y-3 text-sm leading-relaxed text-on-surface-variant">
        {premiumTerms ? (
          <p>
            Buyer&apos;s premium:{" "}
            <span className="font-medium text-on-surface">{premiumTerms}</span> (excluding VAT,
            where applicable), as set out in the Conditions of business.
          </p>
        ) : null}
        <p>
          Import duties, resale royalties, and other charges may apply depending on jurisdiction and
          the nature of the work.
        </p>
        <div className="flex flex-wrap gap-4 pt-1">
          <Link
            href={BUYER_PREMIUM_CONDITIONS_HREF}
            className="font-label text-xs font-medium text-link underline-offset-4 hover:underline"
          >
            {CONDITIONS_OF_BUSINESS_LABEL}
          </Link>
          <Link
            href="/faq"
            className="font-label text-xs font-medium text-link underline-offset-4 hover:underline"
          >
            FAQ
          </Link>
        </div>
      </div>
    ),
  };

  return [
    ...mapLotToAccordionBlocks(lot, artist),
    ...(documentsBlock ? [documentsBlock] : []),
    feesBlock,
    {
      id: "lot-details",
      title: "Lot details",
      hidden: false,
      contentNode: (
        <LotDetailsInline
          lot={lot}
          premiumTerms={premiumTerms}
          minNextBid={minNext}
          saleEndLocalLabel={saleEndLocal}
          currentPrice={lot.currentPrice}
          hasReserve={reserveContext.hasReserve}
          variant="accordion"
        />
      ),
    },
    {
      id: "bid-history",
      title: "Bid history",
      hidden: false,
      contentNode: <BidHistoryInAccordion lotId={lot.id} />,
    },
  ];
}
