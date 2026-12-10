import { SaleCloseLineView } from "@/components/marketing/sale-close-line-view";
import { SaleLifecycleBadge } from "@/components/marketing/sale-lifecycle-badge";
import { ATG_SALE_PILL } from "@/lib/catalog/atg-public-copy";
import type { AlsoLiveRow } from "@/lib/home-sections/also-live";
import { liveCardMayOfferAction } from "@/lib/home-sections/live-card-action";
import { CardLinkCue, CardLinkRaised } from "@auction/marketing-ui/card-link";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import { HomeLiveCardAction } from "./home-live-card-action";
import { HomeLiveCloseLine } from "./home-live-close-line";
import { HomeSaleRow } from "./home-sale-row";

type Props = {
  /** A sale that is open for bidding now and not on the cover. */
  row: AlsoLiveRow;
  signedIn: boolean;
  /** False for staff, who get no bidding actions. */
  canParticipate: boolean;
};

const LINE = "m-0 font-body text-lax-13 leading-5 text-on-surface-variant";

/**
 * One live sale as the shared sale row: the Live badge above the title, how the sale is held with
 * its lot count, the close line, "View lots" and a second action by viewer and sale
 * (`liveCardAction`). No lots, bid totals, Quick look or heart: those belong to the lot cards
 * under it.
 */
export function HomeAlsoLiveRow({ row, signedIn, canParticipate }: Props) {
  const { close, roomLine } = row;
  const staff = signedIn && !canParticipate;
  return (
    <HomeSaleRow
      href={row.href}
      title={row.title}
      picture={row.picture}
      when={
        <SaleLifecycleBadge
          status="active"
          // A sale run on the partner platform says so in its pill, so no chip repeats it.
          {...(row.bidding.kind === "atg" ? { pill: ATG_SALE_PILL.live } : {})}
          className="mb-1 self-start"
        />
      }
      meta={
        <>
          <p className={LINE}>{row.meta}</p>
          {close || roomLine ? (
            <p className={cn(LINE, "flex min-w-0")}>
              {close ? (
                <HomeLiveCloseLine close={close} wrap />
              ) : (
                <SaleCloseLineView text={roomLine ?? ""} icon="room" wrap />
              )}
            </p>
          ) : null}
        </>
      }
      actions={
        <>
          <CardLinkCue className={buttonVariants({ variant: "primary", size: "md" })}>
            View lots
          </CardLinkCue>
          {liveCardMayOfferAction(row.bidding, staff) ? (
            <CardLinkRaised data-testid="also-live-action">
              <HomeLiveCardAction
                saleId={row.id}
                title={row.title}
                bidding={row.bidding}
                signedIn={signedIn}
                canParticipate={canParticipate}
              />
            </CardLinkRaised>
          ) : null}
        </>
      }
    />
  );
}
