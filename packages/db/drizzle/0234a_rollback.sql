-- Drops the staff-entered LAX Auctions sale link. Buttons then fall back to the White Label home.
ALTER TABLE "atg_auction_link" DROP COLUMN IF EXISTS "white_label_url";
