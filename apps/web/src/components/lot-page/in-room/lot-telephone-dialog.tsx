"use client";

import { TelephoneBookingRequestForm } from "@/components/marketing/telephone-booking-request-form";
import type { TelephoneBookingEntity } from "@/components/marketing/telephone-booking-request-form";
import { laxAccountUrl } from "@/lib/lax-account-url";
import type { TelephoneBookingSnapshot } from "@/lib/telephone/telephone-booking-types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Dialog } from "@auction/ui/lax/dialog";
import { Notice } from "@auction/ui/lax/notice";

export type LotTelephoneDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saleId: string;
  lotId: string;
  /** "Lot 12 · Title": what the line is for. */
  lotLine: string;
  buyerEntities: TelephoneBookingEntity[];
  /** The number staff will call; `null` when the person has none on file. */
  contactNumber: string | null;
  onBooked: (booking: TelephoneBookingSnapshot) => void;
};

/**
 * The telephone line request for one lot, in the kit dialog: the same form as the sale page,
 * scoped to this lot. Its own download, as it brings the form's controls and validation with it.
 */
export function LotTelephoneDialog({
  open,
  onOpenChange,
  saleId,
  lotId,
  lotLine,
  buyerEntities,
  contactNumber,
  onBooked,
}: LotTelephoneDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Book a telephone line"
      description={lotLine}
    >
      <div className="grid gap-4 pt-1">
        {contactNumber ? (
          <TelephoneBookingRequestForm
            saleId={saleId}
            lotIds={[lotId]}
            buyerEntities={buyerEntities}
            contactNumber={contactNumber}
            submitLabel="Request telephone line"
            fullWidthSubmit
            onBooked={onBooked}
          />
        ) : (
          <>
            <Notice tone="info" title="Add a mobile number">
              Staff ring the mobile number on your profile when your lot is approaching the block.
            </Notice>
            <ButtonLink
              href={laxAccountUrl("/account/profile")}
              variant="primary"
              size="md"
              className="w-full"
            >
              Add a mobile number
            </ButtonLink>
          </>
        )}
      </div>
    </Dialog>
  );
}
