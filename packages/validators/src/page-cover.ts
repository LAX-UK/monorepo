import { PAGE_COVER_KEYS, PAGE_COVER_LOOKS } from "@auction/types";
import { z } from "zod";
import { coverStorageKeySchema, unitPointSchema, unitRectSchema } from "./sale-cover.js";

export const pageCoverKeySchema = z.enum(PAGE_COVER_KEYS);

export const pageCoverParamsSchema = z.object({ page: pageCoverKeySchema });

/** The cover picture staff choose for a content page. The server reads the picture's size. */
export const setPageCoverBodySchema = z.object({
  imageKey: coverStorageKeySchema,
  focal: unitPointSchema,
  phoneCrop: unitRectSchema.nullable().default(null),
  look: z.enum(PAGE_COVER_LOOKS),
  creditLotId: z.string().uuid().nullable().default(null),
});

export type SetPageCoverBody = z.infer<typeof setPageCoverBodySchema>;
