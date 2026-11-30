import { optionalMoneyField, penceToPounds } from "@/lib/forms/money-field";
import { z } from "zod";

export const TELEPHONE_BOOKING_ERRORS = {
  buyerMissing: "Select a buyer profile",
  authorisedMaxInvalid: "Enter the authorised maximum as an amount, like £5,000, or leave it blank",
  authorisedMaxNotPositive: "Enter an authorised maximum above £0, or leave it blank",
} as const;

/** The "Request telephone line" form, on the lot page and on the sale page. */
export const telephoneBookingFormSchema = z.object({
  buyerLegalEntityId: z.string().uuid(TELEPHONE_BOOKING_ERRORS.buyerMissing),
  /** Whole pence; null for no cap. */
  authorizedMaxPence: optionalMoneyField({
    invalid: TELEPHONE_BOOKING_ERRORS.authorisedMaxInvalid,
    notPositive: TELEPHONE_BOOKING_ERRORS.authorisedMaxNotPositive,
  }),
  buyerNotes: z.string().max(2000).optional(),
});

export type TelephoneBookingFormValues = z.infer<typeof telephoneBookingFormSchema>;

/** The booking request body's optional fields, from checked form values. */
export function telephoneBookingRequestFields(values: TelephoneBookingFormValues): {
  authorizedMax?: number;
  buyerNotes?: string;
} {
  const notes = values.buyerNotes?.trim();
  return {
    ...(values.authorizedMaxPence != null
      ? { authorizedMax: penceToPounds(values.authorizedMaxPence) }
      : {}),
    ...(notes ? { buyerNotes: notes } : {}),
  };
}
