import { saleFollowNames } from "@/components/sections/saleroom/sale-follow-names";
import type { HomeComingUpRow } from "@/lib/home-sections/types";
import { CardLinkRaised } from "@auction/marketing-ui/card-link";
import { CoverTimeLine } from "@auction/marketing-ui/cover/cover-time-line";
import { TextLink } from "@auction/ui/lax/text-link";
import Link from "next/link";
import { HomeSaleRemind } from "./home-sale-remind";
import { HomeSaleRow } from "./home-sale-row";

/**
 * The date line: the start in the one date style, then (within a week) how long to go. The
 * suffix is muted. From 1280px it follows a dot on the date's line; below that (two rows to a
 * line leave little room) it takes its own line, without the dot.
 */
function ComingUpWhen({ row }: { row: HomeComingUpRow }) {
  const { time } = row;
  return (
    <p className="m-0 text-balance font-body text-lax-13 font-medium leading-5 text-on-surface">
      <time dateTime={row.startsAt}>{row.when}</time>
      {time ? (
        <span className="block text-on-surface-variant xl:inline">
          <span aria-hidden className="hidden xl:inline">
            {" · "}
          </span>
          <CoverTimeLine text={time.text} tick={time.tick} />
        </span>
      ) : null}
    </p>
  );
}

/**
 * One coming-up sale as the shared sale row: its picture, the date line, the title (the row's
 * one link), how the sale is held, and Remind me (with "Consign a work" before a catalogue).
 * Both controls are raised above the row's link, never inside it. Remind me is pulled left by
 * its padding so its bell lines up with the text above (a little less on a phone, where the
 * picture is close and the focus ring needs room).
 */
export function HomeComingUpRowItem({
  row,
  signedIn,
}: {
  row: HomeComingUpRow;
  signedIn: boolean;
}) {
  return (
    <HomeSaleRow
      href={row.href}
      title={row.title}
      picture={row.picture}
      when={<ComingUpWhen row={row} />}
      meta={
        <p className="m-0 font-body text-lax-13 leading-5 text-on-surface-variant">{row.meta}</p>
      }
      actions={
        <>
          <CardLinkRaised className="-ml-2 md:-ml-2.5">
            <HomeSaleRemind
              saleId={row.id}
              names={saleFollowNames("Remind me", row.title)}
              saleHref={row.href}
              signedIn={signedIn}
            />
          </CardLinkRaised>
          {row.consign ? (
            <CardLinkRaised className="flex items-center">
              <TextLink href={row.consign.href} Link={Link} className="inline-flex items-center">
                {row.consign.label}
                <span className="sr-only"> for {row.title}</span>
              </TextLink>
            </CardLinkRaised>
          ) : null}
        </>
      }
    />
  );
}
