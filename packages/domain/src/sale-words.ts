/**
 * The words for how a sale runs and where it is bid on, and nothing else, so pages, shared UI and
 * staff screens read one table and a client bundle carries none of the rest of the domain.
 */
export {
  SALE_FORMAT_WORDS,
  saleFormatHomeLine,
  type SaleFormatIcon,
  type SaleFormatWords,
} from "./sale-format-words.js";
export {
  SALE_BIDDING_PLATFORMS,
  isPartnerBiddingPlatform,
  type SaleBiddingPlatform,
} from "./sale-bidding-platform.js";
