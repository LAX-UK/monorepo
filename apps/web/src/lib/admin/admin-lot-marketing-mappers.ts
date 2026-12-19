import { UNREADABLE_AMOUNT, UNREADABLE_AMOUNT_MESSAGE } from "@/lib/forms/money-field";
import type { LotMarketingDetails } from "@auction/types";
import { parsePoundsToPence, toDecimalAmount } from "@auction/ui/lib/money";
import {
  LOT_ESTIMATE_CURRENCY,
  LOT_ESTIMATE_CURRENCY_MESSAGE,
  type UpdateLotMarketingDetailsInput,
} from "@auction/validators";
import { z } from "zod";

/** Wider than API schema: allows empty strings in the form before normalization.
 *
 * Catalogue artist attribution lives on `lot.artist_id` and is edited via
 * {@link AdminLotMarketingForm}'s ArtistAttributionPanel (lot PATCH), not in
 * this marketing-details form. */
export const adminLotMarketingFormValuesSchema = z
  .object({
    estimate: z.object({
      low: z.string().max(32),
      high: z.string().max(32),
      currency: z.string().max(8),
    }),
    conditionReport: z.object({
      summary: z.string().max(5000),
      details: z.string().max(10_000),
      downloadUrl: z.string().max(2048),
    }),
    provenance: z
      .array(z.object({ period: z.string().max(120), note: z.string().max(500) }))
      .max(50),
    exhibitions: z
      .array(
        z.object({
          year: z.string().max(20),
          venue: z.string().max(200),
          note: z.string().max(500),
        }),
      )
      .max(50),
    artistNote: z.string().max(5000),
  })
  .superRefine((values, ctx) => {
    const lowRaw = values.estimate.low.trim();
    const highRaw = values.estimate.high.trim();
    const currencyRaw = values.estimate.currency.trim();
    const hasAnyEstimate = Boolean(lowRaw || highRaw || currencyRaw);
    for (const end of ["low", "high"] as const) {
      if (values.estimate[end] === UNREADABLE_AMOUNT) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: UNREADABLE_AMOUNT_MESSAGE,
          path: ["estimate", end],
        });
      }
    }
    if (hasAnyEstimate) {
      const low = Number.parseFloat(lowRaw);
      const high = Number.parseFloat(highRaw);
      if (lowRaw !== UNREADABLE_AMOUNT && (!lowRaw || Number.isNaN(low) || low < 1)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter the low estimate in pounds",
          path: ["estimate", "low"],
        });
      }
      if (highRaw !== UNREADABLE_AMOUNT && (!highRaw || Number.isNaN(high) || high < 1)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter the high estimate in pounds",
          path: ["estimate", "high"],
        });
      }
      if (!Number.isNaN(low) && !Number.isNaN(high) && low > high) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "The high estimate must be at least the low estimate",
          path: ["estimate", "high"],
        });
      }
      if (!currencyRaw) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Choose the estimate's currency",
          path: ["estimate", "currency"],
        });
      } else if (currencyRaw !== LOT_ESTIMATE_CURRENCY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: LOT_ESTIMATE_CURRENCY_MESSAGE,
          path: ["estimate", "currency"],
        });
      }
    }
    const url = values.conditionReport.downloadUrl.trim();
    if (url) {
      try {
        new URL(url);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid URL",
          path: ["conditionReport", "downloadUrl"],
        });
      }
    }
  });
export type AdminLotMarketingFormValues = z.infer<typeof adminLotMarketingFormValuesSchema>;

/**
 * A stored estimate as the form holds it. Older lots hold free text ("£1,200", " 800 "), which the
 * strict validators would now refuse; read it the way the field does (trim, no commas or pound
 * sign, 2 dp). Text that is not an amount comes back empty rather than failing.
 */
export function storedEstimateText(stored: string | undefined): string {
  const parsed = parsePoundsToPence(stored ?? "");
  if (parsed.ok) return toDecimalAmount(parsed.pence);
  if (parsed.reason === "too_precise") {
    // More than 2 dp ("1200.456"): round to the penny.
    const value = Number((stored ?? "").trim().replace(/^£\s*/, "").replaceAll(",", ""));
    return Number.isFinite(value) ? toDecimalAmount(Math.round(value * 100)) : "";
  }
  return "";
}

export function marketingDetailsToFormValues(md: LotMarketingDetails): AdminLotMarketingFormValues {
  const est = md.estimate;
  return {
    estimate: {
      low: storedEstimateText(est?.low),
      high: storedEstimateText(est?.high),
      currency: est?.currency ?? "GBP",
    },
    conditionReport: {
      summary: md.conditionReport?.summary ?? "",
      details: md.conditionReport?.details ?? "",
      downloadUrl: md.conditionReport?.downloadUrl ?? "",
    },
    provenance:
      md.provenance?.map((p) => ({
        period: p.period ?? "",
        note: p.note,
      })) ?? [],
    exhibitions:
      md.exhibitions?.map((e) => ({
        year: e.year ?? "",
        venue: e.venue,
        note: e.note ?? "",
      })) ?? [],
    artistNote: md.artistNote ?? "",
  };
}

export function formValuesToApiPatch(
  values: AdminLotMarketingFormValues,
): UpdateLotMarketingDetailsInput {
  const e = values.estimate;
  const estimateHas = Boolean(e.low.trim() && e.high.trim() && e.currency.trim());
  const c = values.conditionReport;
  const condHas = Boolean(c.summary.trim() || c.details.trim() || c.downloadUrl.trim());
  const provenance = values.provenance
    .map((p) => ({
      period: p.period.trim() || undefined,
      note: p.note.trim(),
    }))
    .filter((p) => p.note.length > 0);
  const exhibitions = values.exhibitions
    .map((e) => ({
      year: e.year.trim() || undefined,
      venue: e.venue.trim(),
      note: e.note.trim() || undefined,
    }))
    .filter((e) => e.venue.length > 0);
  return {
    estimate: estimateHas
      ? {
          low: e.low.trim(),
          high: e.high.trim(),
          currency: LOT_ESTIMATE_CURRENCY, // the form schema rejects anything else
        }
      : null,
    conditionReport: condHas
      ? {
          summary: c.summary.trim() || undefined,
          details: c.details.trim() || undefined,
          downloadUrl: c.downloadUrl.trim() || undefined,
        }
      : null,
    provenance: provenance.length > 0 ? provenance : null,
    exhibitions: exhibitions.length > 0 ? exhibitions : null,
    artistNote: values.artistNote.trim() ? values.artistNote.trim() : null,
  };
}
