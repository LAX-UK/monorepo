import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import { type LotCardBidAction, lotCardBidAction } from "@/lib/lot-card/lot-card-bid-action";
import { CardLinkCue, CardLinkRaised } from "@auction/marketing-ui/card-link";
import type { LotStatus } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import { Gavel } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

type Props = {
  action: Extract<LotCardBidAction, { href: string }>;
};

/**
 * The full-width button in a lot card's action slot, on every lot grid. Its label names what it
 * does for this viewer (`lotCardBidAction`): "Bid", "Leave a bid", or the sale page's own register
 * step ("Register to bid", "Verify identity to bid", "Set up a buyer profile").
 *
 * "Bid" goes where the card goes (the lot), so it is drawn as a cue inside the card link, not a
 * second link named only "Bid". The other steps go elsewhere and stay real links, raised above the
 * card's link layer.
 */
export function LotCardAction({ action }: Props) {
  if (action.kind === "bid") {
    return (
      <CardLinkCue className={cn(buttonVariants({ variant: "secondary" }), "w-full")}>
        <Gavel aria-hidden className="size-4" />
        {action.label}
      </CardLinkCue>
    );
  }
  return (
    <CardLinkRaised>
      <ButtonLink
        Link={Link}
        href={action.href}
        variant="secondary"
        icon={<Gavel aria-hidden />}
        className="w-full"
      >
        {action.label}
      </ButtonLink>
    </CardLinkRaised>
  );
}

/**
 * The action slot of a lot card on a grid of lots from many sales (search, home, artist and
 * department pages), where the card does not know the lot's sale or the viewer's register step:
 * "Bid" on an open lot (as the sale page's card says for it), and no button otherwise, rather than
 * a label for a step it cannot check. A lot selling on ATG is bid on there, and a lot of an
 * in-room-only sale is bid on in the room, so neither gets one.
 *
 * `mayTakePart` is the viewer's right to take part (`canParticipateAsBuyer` of the page's viewer
 * read): a viewer who may not (staff) gets no action, and none is drawn while the read is pending
 * (`null`). A page with no viewer read of its own (cached) passes `true` and wraps the result in
 * `LotCardViewerGate`, which asks the app's session instead.
 */
export function lotCardGridAction(
  lot: {
    status: LotStatus;
    href: string;
    atgSaleState?: "live" | "ended" | undefined;
    /** The lot's sale is in-room only: it takes no web bid, so the card offers none. */
    inRoomOnly?: boolean | undefined;
  },
  mayTakePart: boolean | null,
): ReactNode {
  if (mayTakePart !== true || isAtgRunLot(lot)) return null;
  const action = lotCardBidAction({
    lotStatus: lot.status,
    lotHref: lot.href,
    sale: null,
    inRoomOnly: lot.inRoomOnly === true,
    viewer: null,
  });
  return action && action.kind !== "pending" ? <LotCardAction action={action} /> : null;
}
