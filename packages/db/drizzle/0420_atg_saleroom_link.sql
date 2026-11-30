-- The address of the sale's page on the-saleroom, which staff add by hand: the ATG API gives no
-- such field. Nullable, so existing sales simply show no link. Validated on the host in the API.
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "saleroom_url" text;
