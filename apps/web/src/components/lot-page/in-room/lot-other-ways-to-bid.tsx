"use client";

import { LazyLotTelephoneDialog } from "@/components/lot-page/in-room/lot-telephone-dialog.lazy";
import { useLotPageViewContext } from "@/components/lot-page/lot-page-view-context";
import { LotStateLine } from "@/components/lot-page/lot-state-line";
import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import type { TelephoneBookingEntity } from "@/components/marketing/telephone-booking-request-form";
import { IN_ROOM_VIEW_BOOKING, inRoomStateLine } from "@/lib/lot-page/in-room-controls";
import { lotPageKeys } from "@/lib/lot-page/use-lot-reads";
import { notify } from "@/lib/ui/notify";
import { GALLERY_CONTACT } from "@auction/branding";
import { IN_ROOM_COPY } from "@auction/domain";
import { Button } from "@auction/ui/lax/button";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";

/** What the telephone line needs of the person and the sale, beyond what the page view says. */
export type LotOtherWaysGate = {
  saleId: string | null;
  buyerEntities: TelephoneBookingEntity[];
  mobileDisplay: string | null;
};

export type LotOtherWaysToBidProps = {
  lot: { id: string; lotNumber: number | null; title: string };
  gate: LotOtherWaysGate;
};

/**
 * The other ways to bid on a lot of a hybrid sale, under its online bid: a telephone line until
 * the sale starts, and the number to ring once it has. The online bid stays the main action, and
 * its maximum already places an absentee-style bid, so nothing here repeats it.
 */
export function LotOtherWaysToBid({ lot, gate }: LotOtherWaysToBidProps) {
  const { live, view, viewer } = useLotPageViewContext();
  const queryClient = useQueryClient();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const ways = live ? view.otherWays : null;
  const offersTelephone = ways?.telephone != null;

  // The sale starts while the dialog is open: lines are no longer booked, so it closes.
  useEffect(() => {
    if (!offersTelephone) setOpen(false);
  }, [offersTelephone]);

  const onBooked = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: lotPageKeys.viewer(lot.id) });
    notify.success(IN_ROOM_COPY.telephoneRequested);
    setOpen(false);
  }, [queryClient, lot.id]);

  if (!ways) return null;
  const bookingId = viewer.inRoom?.telephoneBookingId ?? null;
  const lotLine = [lot.lotNumber !== null ? `Lot ${lot.lotNumber}` : null, lot.title]
    .filter(Boolean)
    .join(" · ");

  return (
    <section aria-labelledby={headingId} className="mt-5 grid gap-3">
      <p
        id={headingId}
        className="m-0 border-t border-lax-line-subtle pt-4 text-lax-13 leading-5 font-medium text-lax-muted"
      >
        {IN_ROOM_COPY.otherWays}
      </p>
      {ways.telephone ? (
        <Button variant="secondary" size="sm" className="w-full" onClick={() => setOpen(true)}>
          {ways.telephone.label}
        </Button>
      ) : null}
      {ways.help ? (
        <p className="m-0 text-lax-13 leading-5 text-lax-muted">
          {ways.help}{" "}
          <a
            href={GALLERY_CONTACT.phoneHref}
            className="whitespace-nowrap text-lax-fg underline underline-offset-2"
          >
            {GALLERY_CONTACT.phone}
          </a>
        </p>
      ) : null}
      {ways.lines.map((line) => (
        <LotStateLine key={line.kind} line={inRoomStateLine(line)} />
      ))}
      {ways.lines.length > 0 && bookingId ? (
        <Link href={`/bids/telephone/${bookingId}`} className={LOT_TEXT_LINK}>
          {IN_ROOM_VIEW_BOOKING}
        </Link>
      ) : null}
      {open && gate.saleId ? (
        <LazyLotTelephoneDialog
          open={open}
          onOpenChange={setOpen}
          saleId={gate.saleId}
          lotId={lot.id}
          lotLine={lotLine}
          buyerEntities={gate.buyerEntities}
          contactNumber={gate.mobileDisplay}
          onBooked={onBooked}
        />
      ) : null}
    </section>
  );
}
