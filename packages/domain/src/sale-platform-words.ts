import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { SaleBiddingPlatform } from "./sale-bidding-platform.js";

/** A platform other than LAX's own bidding. */
export type PartnerBiddingPlatform = Exclude<SaleBiddingPlatform, "lax">;

/**
 * How a page names the platform a sale is bid on. LAX's own bidding is the default and carries no
 * label, so only partner platforms have words; a surface asks for the role it shows and never writes
 * the platform's name itself.
 */
export type SalePlatformWords = {
  /** The bare name, for sentences the short forms below do not cover. */
  name: string;
  /** The company behind the platform, named once in the help popover. */
  company: string;
  /** The site a bidder goes to; a real address, so it is written out. */
  host: string;
  /** The neutral outlined chip that says where the sale is bid on; the arrow is an icon the chip adds. */
  marker: string;
  /** The first time a page mentions the platform, so a reader learns what it is. */
  firstMention: string;
  /** State pill while the sale is live. */
  live: string;
  /** Button that goes to the platform to place a bid. */
  bid: string;
  /** Button that goes to the platform to register for the sale. */
  register: string;
  /** Lot card and pick lines: where the lot is bid on. */
  on: string;
  /** Watching row of a live sale: the words before the moment its lots start closing. */
  closesFrom: string;
  /** Watching row of a sale whose lots are closing now. */
  closingOn: string;
  /** Watching figure of a closed lot with no result to show: where the result is. */
  resultOn: string;
  /** Results band for a lot that sold there. */
  sold: string;
  /** The line under the button, naming the site the bidder goes to. */
  address: string;
  /**
   * My bids: the words before the address in the pointer row for bids placed on the platform. The
   * row ends with the address, which is a link, so it reads "{bidsPointerLead}{host}".
   */
  bidsPointerLead: string;
};

/** How a person signs in on a partner's site: pages and emails say it in these words. */
export const PARTNER_SIGN_IN_NO_NEW_ACCOUNT = `Sign in with your ${LAX_PRODUCT_NAMES.account}; no new account needed.`;

/** The partner platform's name: every wording below is built from it, so it is typed once. */
const ATG_NAME = "ATG";
const ATG_HOST = "auctions.lax.bid";

export const SALE_PLATFORM_WORDS: Readonly<Record<PartnerBiddingPlatform, SalePlatformWords>> = {
  atg: {
    name: ATG_NAME,
    company: "Auction Technology Group",
    host: ATG_HOST,
    marker: `Bidding on ${ATG_NAME}`,
    firstMention: `${ATG_NAME}, our partner auction platform`,
    live: `Live on ${ATG_NAME}`,
    bid: `Bid on ${ATG_NAME}`,
    register: `Register on ${ATG_NAME}`,
    on: `On ${ATG_NAME}`,
    closesFrom: "lots close from",
    closingOn: `closing on ${ATG_NAME}`,
    resultOn: `result on ${ATG_NAME}`,
    sold: `Sold on ${ATG_NAME}`,
    address: `You'll go to ${ATG_HOST}, our ${ATG_NAME} bidding site.`,
    bidsPointerLead: `Bids in sales on ${ATG_NAME} are on `,
  },
};

/** The words for a sale's platform, or null for LAX's own bidding, which is unlabelled. */
export function salePlatformWords(
  platform: SaleBiddingPlatform | undefined,
): SalePlatformWords | null {
  return platform && platform !== "lax" ? SALE_PLATFORM_WORDS[platform] : null;
}
