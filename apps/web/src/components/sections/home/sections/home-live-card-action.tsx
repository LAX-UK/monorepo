"use client";

import { OutboundMark } from "@/components/marketing/outbound-mark";
import {
  type LiveCardBidding,
  type LiveCardViewer,
  liveCardAction,
  liveCardReadsViewer,
} from "@/lib/home-sections/live-card-action";
import { useCoverViewer } from "@/lib/marketing-cover/use-cover-viewer";
import { TextLink } from "@auction/ui/lax/text-link";
import Link from "next/link";

type Props = {
  saleId: string;
  title: string;
  bidding: LiveCardBidding;
  signedIn: boolean;
  /** False for staff, who get no bidding actions. */
  canParticipate: boolean;
};

/**
 * The second action of a live card, by `liveCardAction`: "Register to bid", the bidder's own
 * status, a link to the partner platform, or nothing. The page is cached for everyone, so the
 * signed-in buyer's registration is read in the browser; until it is known (and for a visitor)
 * the visitor's action shows.
 */
export function HomeLiveCardAction({ saleId, title, bidding, signedIn, canParticipate }: Props) {
  const staff = signedIn && !canParticipate;
  const registration = useCoverViewer(
    liveCardReadsViewer(bidding, signedIn && !staff) ? saleId : null,
    signedIn,
  );
  const viewer: LiveCardViewer = staff ? "staff" : registration;
  const action = liveCardAction(bidding, viewer);
  if (!action) return null;
  if (action.kind === "status") {
    return (
      <p
        data-live-card-status=""
        className="m-0 inline-flex items-center gap-2 font-body text-lax-13 leading-5 text-on-surface-variant"
      >
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
        {action.label}
      </p>
    );
  }
  return (
    <TextLink
      href={action.href}
      // A partner's site opens in this tab, like every link to one: a plain anchor with the arrow.
      {...(action.external ? {} : { Link })}
      className="inline-flex w-fit items-center gap-1.5"
    >
      {action.label}
      <span className="sr-only"> for {title}</span>
      {action.external ? <OutboundMark /> : null}
    </TextLink>
  );
}
