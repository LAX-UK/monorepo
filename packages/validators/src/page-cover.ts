import { PAGE_COVER_ALT_MAX_LENGTH, PAGE_COVER_KEYS, PAGE_COVER_LOOKS } from "@auction/types";
import { z } from "zod";
import { coverStorageKeySchema, unitPointSchema, unitRectSchema } from "./sale-cover.js";

export const pageCoverKeySchema = z.enum(PAGE_COVER_KEYS);

export const pageCoverParamsSchema = z.object({ page: pageCoverKeySchema });

/** The cover picture staff choose for a content page. The server reads the picture's size. */
export const setPageCoverBodySchema = z
  .object({
    imageKey: coverStorageKeySchema,
    focal: unitPointSchema,
    phoneCrop: unitRectSchema.nullable().default(null),
    look: z.enum(PAGE_COVER_LOOKS),
    creditLotId: z.string().uuid().nullable().default(null),
    /** What the picture shows. An empty entry means none was given. */
    alt: z
      .string()
      .trim()
      .max(PAGE_COVER_ALT_MAX_LENGTH)
      .nullable()
      .default(null)
      .transform((value) => (value === "" ? null : value)),
  })
  .superRefine((body, ctx) => {
    // An object cover shows the whole picture beside the title; a credit line names the lot, and
    // otherwise the picture needs words for people who cannot see it.
    if (body.look === "object" && body.creditLotId === null && body.alt === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alt"],
        message: "Describe the picture, or credit the lot it shows.",
      });
    }
  });

export const pageCoverCreditLotParamsSchema = z.object({ lotId: z.string().uuid() });

export type SetPageCoverBody = z.infer<typeof setPageCoverBodySchema>;
