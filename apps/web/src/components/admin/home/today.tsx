import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeTodayBlock } from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { type AgendaEvent, AgendaTimeline } from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import type { HomeTodayDto, HomeTodayEventDto } from "@auction/validators";
import type * as React from "react";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";

/**
 * One of today's events as the kit's timeline takes it. Legal due dates are the only red ones and
 * are labelled Legal; a sale opening or closing is labelled Sale, with the live dot while it is
 * live (H19). Whether an event is past is the clock's job in the timeline, not the API's flag, so
 * the muted events move on as the page's `now` does.
 */
export function toAgendaEvent(event: HomeTodayEventDto): AgendaEvent {
  return {
    id: event.id,
    at: event.at,
    title: event.title,
    ...(event.detail ? { detail: event.detail } : {}),
    kind: event.kind,
    ...(event.live ? { live: true } : {}),
    ...(event.href ? { href: event.href } : {}),
  };
}

export type TodayProps = {
  load: HomeLoad<HomeTodayDto> | "loading";
  now: Date;
  Link?: LinkComponent;
  retry?: React.ReactNode;
};

/**
 * Today as one timeline (H19, H26): the kit's AgendaTimeline, left to right with a now marker from
 * 768px and top to bottom on a phone, up to five events then "N more today". When some kinds of
 * event could not be read, the ones that could are still drawn; an empty day is only claimed when
 * every source answered, and a partial day says so, with Try again, under the events.
 */
export function Today({ load, now, Link = HomePageLink, retry }: TodayProps) {
  if (load === "loading")
    return <AgendaTimeline events={[]} now={now} Link={Link} state="loading" />;
  if (load.status === "forbidden") return null;
  const failedEverything =
    load.status === "ready" && load.data.events.length === 0 && load.data.unavailable.length > 0;
  if (load.status === "unavailable" || failedEverything) {
    return (
      <AgendaTimeline
        events={[]}
        now={now}
        Link={Link}
        state="error"
        {...(retry ? { retry } : {})}
      />
    );
  }
  return (
    <AgendaTimeline
      events={load.data.events.map(toAgendaEvent)}
      now={now}
      Link={Link}
      partial={load.data.unavailable.length > 0}
      {...(retry ? { retry } : {})}
    />
  );
}

export function TodaySkeleton() {
  return <Today load="loading" now={new Date()} />;
}

/** The streamed block: today's own read. */
export async function TodaySection({
  block,
  now = new Date(),
  Link = HomePageLink,
  StateLink = HomeStateLink,
}: {
  block: HomeTodayBlock;
  now?: Date;
  Link?: LinkComponent;
  StateLink?: LinkComponent;
}) {
  const load = await block.load();
  return (
    <Today
      load={load}
      now={now}
      Link={Link}
      retry={<HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />}
    />
  );
}
