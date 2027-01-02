import { z } from "zod";

/** A sale's start time was moved. Ids and instants only; nothing that names a person. */
export const saleRescheduledPayloadSchema = z.object({
  saleId: z.string().uuid(),
  previousStartAt: z.string().datetime(),
  newStartAt: z.string().datetime(),
});

/** A partner platform's sale went on public sale, with the choice and count the alerts read. */
export const salePartnerListedPayloadSchema = z.object({
  saleId: z.string().uuid(),
  announce: z.boolean(),
  lotCount: z.number().int().nonnegative(),
});

export const SaleEventSchemas = {
  "sale.partner_listed": salePartnerListedPayloadSchema,
  "sale.rescheduled": saleRescheduledPayloadSchema,
} as const;

export type SaleRescheduledPayload = z.infer<typeof saleRescheduledPayloadSchema>;
