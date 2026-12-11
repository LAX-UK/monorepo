-- The cover picture staff choose for a LAX Bid content page (Sell, About, Private sales), one row
-- per page: the stored picture and its size, where the subject sits, the area that stays in frame
-- on a phone, whether the picture is shown as a photo or as an object, and the sold lot it comes
-- from. The table starts empty and a page with no row has no staff pick, so every page is
-- unchanged until staff choose a picture. Additive: a new table that nothing reads until the new
-- release is running. Only api_app holds grants on it, the default for Bid tables.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "page_cover" (
  "page_key" text PRIMARY KEY NOT NULL,
  "image_key" text NOT NULL,
  "image_width" integer NOT NULL,
  "image_height" integer NOT NULL,
  "focal_x" double precision NOT NULL,
  "focal_y" double precision NOT NULL,
  "phone_crop_x" double precision,
  "phone_crop_y" double precision,
  "phone_crop_width" double precision,
  "phone_crop_height" double precision,
  "look" text NOT NULL,
  "alt" text,
  "credit_lot_id" uuid REFERENCES "lot"("id") ON DELETE SET NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" text,
  CONSTRAINT "page_cover_page_key" CHECK ("page_key" IN ('sell', 'about', 'private_sales')),
  CONSTRAINT "page_cover_look" CHECK ("look" IN ('photo', 'object')),
  CONSTRAINT "page_cover_alt_length" CHECK ("alt" IS NULL OR char_length("alt") BETWEEN 1 AND 300),
  CONSTRAINT "page_cover_image_key_length" CHECK (char_length("image_key") BETWEEN 1 AND 1024),
  CONSTRAINT "page_cover_size" CHECK ("image_width" > 0 AND "image_height" > 0),
  CONSTRAINT "page_cover_focal_range" CHECK ("focal_x" BETWEEN 0 AND 1 AND "focal_y" BETWEEN 0 AND 1),
  CONSTRAINT "page_cover_phone_crop" CHECK (
    ("phone_crop_x" IS NULL AND "phone_crop_y" IS NULL AND "phone_crop_width" IS NULL AND "phone_crop_height" IS NULL)
    OR (num_nonnulls("phone_crop_x", "phone_crop_y", "phone_crop_width", "phone_crop_height") = 4
      AND "phone_crop_x" >= 0 AND "phone_crop_y" >= 0
      AND "phone_crop_width" > 0 AND "phone_crop_height" > 0
      AND "phone_crop_x" + "phone_crop_width" <= 1
      AND "phone_crop_y" + "phone_crop_height" <= 1)
  )
);
