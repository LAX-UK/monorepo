"use client";

import { type AgendaEvent, AgendaTimeline } from "../display/agenda-timeline.js";
import { type LiveSale, LiveSaleBanner } from "../display/live-sale-banner.js";
import { ProgressList, ProgressListRow } from "../display/progress-list-row.js";
import { Link } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const ACTIONS = [
  { label: "Open console", href: "#console" },
  { label: "View sale", href: "#sale" },
] as const;

const WATCHES: LiveSale = {
  id: "w",
  title: "Watches and Fine Jewellery",
  department: "Watches",
  cover: null,
  countdown: "First lot closes in 3h 28m",
  bids: "412",
  bidders: "96",
  actions: ACTIONS,
};

const WINE: LiveSale = {
  id: "v",
  title: "Fine Wine and Spirits",
  department: "Wine",
  cover: null,
  countdown: "Lot 17 of 180 · closing now",
  bids: "1,208",
  bidders: "211",
  hammer: "£213k",
  actions: ACTIONS,
};

const ART: LiveSale = {
  id: "a",
  title: "Modern and Contemporary Art, Part II, with a very long title that has to wrap",
  department: "Art",
  cover: null,
  countdown: "Lot 3 of 90 · 42m 10s to close",
  bids: "88",
  bidders: "40",
  hammer: "£4.86m",
};

export function SheetLiveSales() {
  return (
    <KitSection
      id="kit-live-sales"
      title="LiveSaleBanner"
      description="Sales that are live now, up to three. The caller words the countdown; hammer and actions appear only for people who may see them. The dot pulses every 2 seconds and holds still under reduced motion."
    >
      <KitState label="One sale, before the first lot closes">
        <LiveSaleBanner sales={[WATCHES]} Link={Link} />
      </KitState>
      <KitState label="Three sales, with hammer and a lot closing now">
        <LiveSaleBanner sales={[WINE, WATCHES, ART]} Link={Link} />
      </KitState>
      <KitState label="Without saleroom access">
        <LiveSaleBanner sales={[{ ...WATCHES, actions: [] }]} Link={Link} />
      </KitState>
    </KitSection>
  );
}

const NOW = new Date("2026-12-21T14:32:00Z");

const DAY: readonly AgendaEvent[] = [
  {
    id: "1",
    at: "2026-12-21T09:00:00Z",
    title: "Collection: Mayfair",
    detail: "Watches",
    kind: "other",
  },
  {
    id: "2",
    at: "2026-12-21T10:30:00Z",
    title: "Wine sale closes",
    detail: "Fine Wine and Spirits",
    kind: "sale",
  },
  {
    id: "3",
    at: "2026-12-21T15:00:00Z",
    title: "Data request due: J. Moore",
    detail: "Subject access",
    kind: "legal",
    href: "#legal",
  },
  {
    id: "4",
    at: "2026-12-21T17:00:00Z",
    title: "Watches sale opens",
    detail: "Live now from 17:00",
    kind: "sale",
    live: true,
  },
  {
    id: "5",
    at: "2026-12-21T18:30:00Z",
    title: "Telephone lines open",
    detail: "Lines 1 to 6",
    kind: "other",
  },
  { id: "6", at: "2026-12-21T19:00:00Z", title: "Dispute reply due", kind: "legal" },
  { id: "7", at: "2026-12-21T20:00:00Z", title: "Collection: Soho", kind: "other" },
];

export function SheetAgenda() {
  return (
    <KitSection
      id="kit-agenda"
      title="AgendaTimeline"
      description="Today as one timeline in London time: left to right with a now marker, top to bottom on a phone. Five events, then a count. Past events are muted, the next is semibold, and red is for legal deadlines only."
    >
      <KitState label="Default">
        <AgendaTimeline events={DAY.slice(1, 6)} now={NOW} Link={Link} />
      </KitState>
      <KitState label="More than five">
        <AgendaTimeline events={DAY} now={NOW} Link={Link} />
      </KitState>
      <KitState label="Before the first event">
        <AgendaTimeline
          events={DAY.slice(2, 5)}
          now={new Date("2026-12-21T08:00:00Z")}
          Link={Link}
        />
      </KitState>
      <KitState label="Everything has passed">
        <AgendaTimeline
          events={DAY.slice(0, 2)}
          now={new Date("2026-12-21T21:00:00Z")}
          Link={Link}
        />
      </KitState>
      <KitState label="Empty">
        <AgendaTimeline events={[]} now={NOW} Link={Link} />
      </KitState>
    </KitSection>
  );
}

export function SheetProgressRows() {
  return (
    <KitSection
      id="kit-progress-rows"
      title="ProgressListRow"
      description="A sale or batch with how far along it is. The whole row is a link; the badge's tooltip lists what is blocking."
    >
      <KitState label="Live, ready and blocked">
        <ProgressList title="Sales">
          <ProgressListRow
            Link={Link}
            href="#a"
            title="Fine Wine and Spirits"
            department="Wine"
            cover={null}
            dates="Live · closes Mon 21 Dec"
            progressLabel="180 of 180 published"
            value={180}
            max={180}
            status={{ tone: "live", label: "Live", live: true }}
          />
          <ProgressListRow
            Link={Link}
            href="#b"
            title="Watches and Fine Jewellery"
            department="Watches"
            cover={null}
            dates="Opens Thu 24 Dec · In 3 days"
            progressLabel="96 of 120 published"
            value={96}
            max={120}
            status={{ tone: "warning", label: "2 blockers" }}
            blockers={["24 lots have no estimate", "Catalogue essay not approved"]}
            tags={["On ATG"]}
          />
          <ProgressListRow
            Link={Link}
            href="#c"
            title="Modern and Contemporary Art, Part II, with a very long title that has to wrap"
            department="Art"
            cover={null}
            dates="Opens Fri 8 Jan · In 18 days"
            progressLabel="12 of 90 published"
            value={12}
            max={90}
            status={{ tone: "neutral", label: "Not ready" }}
          />
          <ProgressListRow
            Link={Link}
            href="#d"
            title="Rare Books"
            department="Books"
            cover={null}
            dates="Opens Tue 12 Jan"
            progressLabel="60 of 60 published"
            value={60}
            max={60}
            status={{ tone: "success", label: "Ready" }}
          />
        </ProgressList>
      </KitState>
    </KitSection>
  );
}
