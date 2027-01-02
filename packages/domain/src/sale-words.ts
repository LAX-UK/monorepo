/**
 * The words for how a sale runs and where it is bid on, and nothing else, so pages, shared UI and
 * staff screens read one table and a client bundle carries none of the rest of the domain.
 */
export {
  SALE_FORMAT_WORDS,
  saleFormatHomeLine,
  saleFormatOneLine,
  type SaleFormatIcon,
  type SaleFormatWords,
} from "./sale-format-words.js";
export {
  isPartnerBiddingPlatform,
  type SaleBiddingPlatform,
} from "./sale-bidding-platform.js";
export {
  PARTNER_SIGN_IN_NO_NEW_ACCOUNT,
  SALE_PLATFORM_WORDS,
  salePlatformWords,
  type PartnerBiddingPlatform,
  type SalePlatformWords,
} from "./sale-platform-words.js";
export {
  HOW_TO_BID_OPTIONS,
  SALE_HOW_TO_BID_WORDS,
  type HowToBid,
} from "./sale-how-to-bid.js";
