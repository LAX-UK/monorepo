import { legalEntityFor } from "@auction/branding";

/** Trading name of the company that operates LAX Bid (single source: @auction/branding). */
export const TRADING_NAME = legalEntityFor("bid").tradingName;

/** Brand line used across the event site, e.g. "LAX — London Auction Xchange". */
export const SITE_NAME = `LAX — ${TRADING_NAME}`;
