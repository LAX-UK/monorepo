-- Staff choices for the LAX Bid home page that belong to no sale, one row per setting. The first
-- is the still picture beside "Thinking of selling?", shown only when no sold work or coming-up
-- highlight can fill the band. The table starts empty and an absent setting is unset, so the
-- home page is unchanged until staff choose a picture. Additive: a new table.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bid_home_setting" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" text,
  CONSTRAINT "bid_home_setting_value_length" CHECK (char_length("value") BETWEEN 1 AND 1024)
);
