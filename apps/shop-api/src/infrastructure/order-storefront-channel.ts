import { shopOrder } from "@auction/db/schema";
import { sql } from "drizzle-orm";

/**
 * The storefront an order belongs to, for the buyer's own views (their portfolio, orders and data
 * export). A print sold in the gallery (`gallery`, 0414) is a LAX Shop print and its order lives in
 * LAX Shop, so it reads as `shop`; staff views read the stored channel itself.
 */
export const orderStorefrontChannelSql = sql<
  "shop" | "art"
>`(case when ${shopOrder.salesChannel} = 'gallery' then 'shop' else ${shopOrder.salesChannel}::text end)`;
