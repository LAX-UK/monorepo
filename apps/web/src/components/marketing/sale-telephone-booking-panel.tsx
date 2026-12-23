"use client";

import type { TelephoneBookingSnapshot } from "@/lib/telephone/telephone-booking-types";
import {
  type TelephoneBookingEntity,
  TelephoneBookingRequestForm,
} from "./telephone-booking-request-form";

export type TelephoneBookingPanelEntity = TelephoneBookingEntity;

export type SaleTelephoneBookingPanelFormProps = {
  saleId: string;
  buyerEntities: TelephoneBookingPanelEntity[];
  /** The number staff will call, as shown to the bidder. */
  contactNumber: string | null;
  onBooked: (booking: TelephoneBookingSnapshot) => void;
};

/**
 * The request form of the telephone booking card. It is its own download (react-hook-form, the form controls and
 * the validation schema): only an eligible bidder reaches it, as the section nears the screen.
 */
export function SaleTelephoneBookingPanelForm(props: SaleTelephoneBookingPanelFormProps) {
  return <TelephoneBookingRequestForm {...props} submitLabel="Request telephone line" />;
}
