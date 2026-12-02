"use client";

import { BidDialogBoundary } from "@/components/lot-page/bid/bid-dialog-boundary";
import { LazyLotBidDialog, preloadBidDialog } from "@/components/lot-page/bid/bid-dialog.lazy";
import { LotBidEntryPending } from "@/components/lot-page/bid/lot-bid-entry";
import { LazyLotTelephoneDialog } from "@/components/lot-page/in-room/lot-telephone-dialog.lazy";
import { useLotPageViewContext } from "@/components/lot-page/lot-page-view-context";
import { LotPhoneBar } from "@/components/lot-page/lot-phone-bar";
import { LotStateLine } from "@/components/lot-page/lot-state-line";
import type { TelephoneBookingEntity } from "@/components/marketing/telephone-booking-request-form";
import { PaddleLine } from "@/components/sections/saleroom/paddle-line";
import { useLotPorts } from "@/lib/context/lot-ports";
import { createBidSubmitter } from "@/lib/lot-page/bid-dialog/bid-submitter";
import type { PlacedBidResult } from "@/lib/lot-page/bid-dialog/use-bid-dialog";
import {
  IN_ROOM_VIEW_BOOKING,
  type InRoomLinkHrefs,
  inRoomAsksToCall,
  inRoomBarLabel,
  inRoomControlLabel,
  inRoomStandingOf,
  inRoomStateLine,
} from "@/lib/lot-page/in-room-controls";
import { formatLotMoney } from "@/lib/lot-page/lot-money";
import { buildPhoneBarSummary } from "@/lib/lot-page/phone-bar";
import { lotPageKeys } from "@/lib/lot-page/use-lot-reads";
import { notify } from "@/lib/ui/notify";
import { GALLERY_CONTACT } from "@auction/branding";
import type {
  BuyersPremiumTerms,
  InRoomAction,
  InRoomControl,
  InRoomIntent,
} from "@auction/domain";
import type { Lot, PublicLotView, SaleDeliveryMode } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { useQueryClient } from "@tanstack/react-query";
import { Video } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** Whether the action offers the step, as the main or the second control. */
function hasIntent(action: InRoomAction | null | undefined, intent: InRoomIntent): boolean {
  return action?.primary?.intent === intent || action?.secondary?.intent === intent;
}

/** What the in-room action needs of the person and the sale, beyond what the page view says. */
export type LotInRoomGate = {
  /** Where each step that is a link takes the person. */
  hrefs: InRoomLinkHrefs;
  saleId: string | null;
  deliveryMode: SaleDeliveryMode | undefined;
  /** The account the absentee bid is left for. */
  actingLegalEntityId: string | null;
  accountName: string | null;
  buyerEntities: TelephoneBookingEntity[];
  mobileDisplay: string | null;
};

export type LotInRoomEntryProps = {
  auction: Lot | PublicLotView;
  artistName: string | null;
  buyersPremium: BuyersPremiumTerms | null;
  gate: LotInRoomGate;
};

type LinkIntent = "sign_in" | "register" | "verify";

const LINK_INTENTS: ReadonlySet<InRoomIntent> = new Set<InRoomIntent>([
  "sign_in",
  "register",
  "verify",
]);

function isLinkIntent(intent: InRoomIntent): intent is LinkIntent {
  return LINK_INTENTS.has(intent);
}

/** Starts fetching the absentee dialog when its button is approached, so it opens at once. */
function warmBidDialog() {
  preloadBidDialog().catch(() => {});
}

type Emphasis = "primary" | "secondary" | "bar";

const EMPHASIS = {
  primary: { variant: "primary", className: "w-full" },
  secondary: { variant: "secondary", className: "w-full" },
  bar: { variant: "primary", className: "w-auto min-w-[8.25rem] shrink-0" },
} as const;

/** One control: a link for the steps before bidding, a button for the two dialogs. */
function InRoomControlButton({
  control,
  label,
  emphasis,
  hrefs,
  onAbsentee,
  onTelephone,
}: {
  control: InRoomControl;
  label: string;
  emphasis: Emphasis;
  hrefs: InRoomLinkHrefs;
  onAbsentee: () => void;
  onTelephone: () => void;
}) {
  const common = { size: "lg", ...EMPHASIS[emphasis] } as const;
  const { intent } = control;
  if (isLinkIntent(intent)) {
    return (
      <ButtonLink href={hrefs[intent]} Link={Link} {...common}>
        {label}
      </ButtonLink>
    );
  }
  if (intent === "absentee") {
    return (
      <Button
        {...common}
        onClick={onAbsentee}
        onPointerEnter={warmBidDialog}
        onFocus={warmBidDialog}
        onPointerDown={warmBidDialog}
      >
        {label}
      </Button>
    );
  }
  return (
    <Button {...common} onClick={onTelephone}>
      {label}
    </Button>
  );
}

/** The sentence under the buttons; the one that sends the bidder to the phone carries the number. */
function InRoomHelp({ action }: { action: InRoomAction }) {
  if (!action.help) return null;
  return (
    <p className="m-0 text-lax-13 leading-5 text-lax-muted">
      {action.help}
      {inRoomAsksToCall(action) ? (
        <>
          {" "}
          <a
            href={GALLERY_CONTACT.phoneHref}
            className="whitespace-nowrap text-lax-fg underline underline-offset-2"
          >
            {GALLERY_CONTACT.phone}
          </a>
        </>
      ) : null}
    </p>
  );
}

/**
 * The action area of a lot in an in-room-only sale: sign in, register or verify first, then an
 * absentee bid and a telephone line. There is no online bid, so there is no path to place one;
 * the absentee dialog opens at its maximum and leaves a standing bid for the room.
 */
export function LotInRoomEntry(props: LotInRoomEntryProps) {
  const { live } = useLotPageViewContext();
  // Shut until the first live read lands: the cached page does not know the lot's state yet.
  if (!live) return <LotBidEntryPending />;
  return <LotInRoomEntryLive {...props} />;
}

function LotInRoomEntryLive({
  auction: lot,
  artistName,
  buyersPremium,
  gate,
}: LotInRoomEntryProps) {
  const { view, viewer, currentPrice, nowMs } = useLotPageViewContext();
  const { bidWriter, absenteeBidWriter } = useLotPorts();
  const queryClient = useQueryClient();
  const entryRef = useRef<HTMLDivElement | null>(null);
  const [absentee, setAbsentee] = useState({ open: false, session: 0 });
  const [telephoneOpen, setTelephoneOpen] = useState(false);

  const submitter = useMemo(
    () => createBidSubmitter({ bidWriter, absenteeBidWriter }),
    [bidWriter, absenteeBidWriter],
  );
  const format = useMemo(() => ({ money: (amount: string) => formatLotMoney(amount) }), []);
  const pricedLot = useMemo(
    () => ({
      id: lot.id,
      auctionType: lot.auctionType,
      currentPrice,
      startingPrice: lot.startingPrice,
      minBidIncrement: lot.minBidIncrement,
    }),
    [lot.id, lot.auctionType, lot.startingPrice, lot.minBidIncrement, currentPrice],
  );

  const refreshViewer = useCallback(
    () => queryClient.invalidateQueries({ queryKey: lotPageKeys.viewer(lot.id) }),
    [queryClient, lot.id],
  );
  const openAbsentee = useCallback(
    () => setAbsentee((current) => ({ open: true, session: current.session + 1 })),
    [],
  );
  const onAbsenteeSaved = useCallback(
    (result: PlacedBidResult) => {
      void refreshViewer();
      // The toaster is a polite live region: it says this once, so it is not announced again.
      notify.success(`Absentee bid set: up to ${format.money(result.amount)}`);
      setAbsentee((current) => ({ ...current, open: false }));
    },
    [format, refreshViewer],
  );
  const onTelephoneRequested = useCallback(() => {
    void refreshViewer();
    notify.success("Telephone line requested");
    setTelephoneOpen(false);
  }, [refreshViewer]);

  const action = view.inRoom;
  const offersAbsentee = hasIntent(action, "absentee");
  const offersTelephone = hasIntent(action, "telephone");

  // The sale starts while a dialog is open: the action stops offering that step, so the dialog
  // closes and focus returns to the action area, which now says what to do instead.
  useEffect(() => {
    const absenteeStale = !offersAbsentee && absentee.open;
    const telephoneStale = !offersTelephone && telephoneOpen;
    if (!absenteeStale && !telephoneStale) return;
    if (absenteeStale) setAbsentee((current) => ({ ...current, open: false }));
    if (telephoneStale) setTelephoneOpen(false);
    entryRef.current?.focus();
  }, [offersAbsentee, offersTelephone, absentee.open, telephoneOpen]);

  if (!action) return null;

  const standing = inRoomStandingOf(action);
  const lotLine = [lot.lotNumber !== null ? `Lot ${lot.lotNumber}` : null, lot.title]
    .filter(Boolean)
    .join(" · ");
  const phoneBar = buildPhoneBarSummary(view, nowMs, viewer.position);
  const barLabel = inRoomBarLabel(action);
  const bookingId = viewer.inRoom?.telephoneBookingId ?? null;
  const viewBookingHref = bookingId ? `/bids/telephone/${bookingId}` : null;
  const paddle = viewer.inRoom?.paddle ?? null;

  const button = (control: InRoomControl, emphasis: Emphasis, label: string) => (
    <InRoomControlButton
      control={control}
      label={label}
      emphasis={emphasis}
      hrefs={gate.hrefs}
      onAbsentee={openAbsentee}
      onTelephone={() => setTelephoneOpen(true)}
    />
  );
  // A person who holds a line is offered the booking, not another request for it.
  const secondary =
    action.secondary?.intent === "telephone" && standing.telephoneLine ? (
      viewBookingHref ? (
        <ButtonLink
          href={viewBookingHref}
          Link={Link}
          variant="secondary"
          size="lg"
          className="w-full"
        >
          {IN_ROOM_VIEW_BOOKING}
        </ButtonLink>
      ) : null
    ) : action.secondary ? (
      button(action.secondary, "secondary", action.secondary.label)
    ) : null;
  const barButton =
    action.primary && barLabel ? (
      button(action.primary, "bar", barLabel)
    ) : barLabel && viewBookingHref ? (
      <ButtonLink
        href={viewBookingHref}
        Link={Link}
        variant="primary"
        size="lg"
        className="w-auto min-w-[8.25rem] shrink-0"
      >
        {barLabel}
      </ButtonLink>
    ) : null;

  return (
    <div ref={entryRef} id="lot-bid-entry" tabIndex={-1} className="scroll-mt-28 outline-none">
      <div className="grid gap-3">
        {action.primary
          ? button(action.primary, "primary", inRoomControlLabel(action.primary, standing))
          : null}
        {secondary}
        <InRoomHelp action={action} />
        {action.lines
          // A step already on the button is not said twice.
          .filter((line) => line.text !== action.primary?.label)
          .map((line) => (
            <LotStateLine key={line.kind} line={inRoomStateLine(line)} />
          ))}
        {paddle !== null ? (
          <p className="m-0 text-lax-13 leading-5 text-lax-muted">
            <PaddleLine deliveryMode={gate.deliveryMode} paddle={paddle} />
          </p>
        ) : null}
      </div>
      {phoneBar && barButton ? (
        <LotPhoneBar summary={phoneBar} target={entryRef}>
          {barButton}
        </LotPhoneBar>
      ) : phoneBar?.watchHref ? (
        // Nothing to ask of the room yet: the bar's one action is to watch it.
        <LotPhoneBar summary={{ ...phoneBar, watchHref: null }} target={entryRef}>
          <ButtonLink
            href={phoneBar.watchHref}
            Link={Link}
            variant="primary"
            size="lg"
            icon={<Video aria-hidden />}
            className="w-auto min-w-[8.25rem] shrink-0"
          >
            Watch
          </ButtonLink>
        </LotPhoneBar>
      ) : null}
      {absentee.session > 0 ? (
        <BidDialogBoundary
          onDismiss={() => setAbsentee((current) => ({ ...current, open: false }))}
        >
          <LazyLotBidDialog
            open={absentee.open}
            session={absentee.session}
            start="maximum"
            onOpenChange={(next) => setAbsentee((current) => ({ ...current, open: next }))}
            onPlaced={onAbsenteeSaved}
            registerHref={gate.hrefs.register}
            returnFocusFallback={() => entryRef.current}
            // Only a maximum can be left, and it is saved as a standing absentee bid.
            modes={["maximum"]}
            scheduled
            inRoom
            changing={standing.absenteeSet}
            lot={pricedLot}
            display={{ lotNumber: lot.lotNumber, title: lot.title, artistName }}
            terms={buyersPremium}
            agentLimitLeft={viewer.agentLimitLeft}
            estimateHigh={lot.marketingDetails.estimate?.high ?? null}
            accountName={gate.accountName}
            legalEntityId={gate.actingLegalEntityId}
            submitter={submitter}
            format={format}
          />
        </BidDialogBoundary>
      ) : null}
      {telephoneOpen && gate.saleId ? (
        <LazyLotTelephoneDialog
          open={telephoneOpen}
          onOpenChange={setTelephoneOpen}
          saleId={gate.saleId}
          lotId={lot.id}
          lotLine={lotLine}
          buyerEntities={gate.buyerEntities}
          contactNumber={gate.mobileDisplay}
          onBooked={onTelephoneRequested}
        />
      ) : null}
    </div>
  );
}
