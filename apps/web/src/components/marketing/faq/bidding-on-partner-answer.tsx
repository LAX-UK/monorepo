import { OutboundMark } from "@/components/marketing/outbound-mark";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

const PARTNER = SALE_PLATFORM_WORDS.atg;
const BID = LAX_PRODUCT_NAMES.bid;
const ACCOUNT = LAX_PRODUCT_NAMES.account;

/** The answer to "Why do some sales say Bidding on ATG?", in the three paragraphs it is shown in. */
const OPENING = `Some ${BID} sales take their bids on ${PARTNER.firstMention}. These sales carry a "`;
const OPENING_END = `" label.`;
const GOING = `When you choose to bid, you go to ${PARTNER.host}, our ${PARTNER.name} bidding site, and sign in with your ${ACCOUNT}. You don't need a new account. You register for the sale and place your bids there. Its terms and charges are shown on the sale page.`;
const AFTER = `After the sale closes, the results appear here on ${BID}. All other sales take their bids here on ${BID}, so they carry no label.`;

/** The same answer as plain text for search results and structured data, the arrow written out. */
export const BIDDING_ON_PARTNER_BODY = `${OPENING}${PARTNER.marker} ↗${OPENING_END} ${GOING} ${AFTER}`;

/** The answer as shown on the FAQ page: the label's arrow is the site's decorative outbound mark. */
export function BiddingOnPartnerAnswer() {
  return (
    <div className="space-y-3">
      <p>
        {OPENING}
        {PARTNER.marker} <OutboundMark className="inline align-text-bottom" />
        {OPENING_END}
      </p>
      <p>{GOING}</p>
      <p>{AFTER}</p>
    </div>
  );
}
