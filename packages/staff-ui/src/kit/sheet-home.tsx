"use client";

import { type AgendaEvent, AgendaTimeline } from "../display/agenda-timeline.js";
import { type LiveSale, LiveSaleBanner } from "../display/live-sale-banner.js";
import { ProgressList, ProgressListRow } from "../display/progress-list-row.js";
import { Link } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const CLOCK = new Date("2026-12-21T14:32:00Z");
const after = (minutes: number, seconds = 0) =>
  new Date(CLOCK.getTime() + (minutes * 60 + seconds) * 1000).toISOString();

const WATCHES: LiveSale = {
  id: "w",
  title: "Watches and Fine Jewellery",
  department: "Watches",
  cover: null,
  firstLotClosesAt: after(3 * 60 + 28),
  bids: 412,
  bidders: 96,
  closesFrom: "18:00 GMT",
  href: "#sale",
  consoleHref: "#console",
};

const WINE: LiveSale = {
  id: "v",
  title: "Fine Wine and Spirits",
  department: "Wine",
  cover: null,
  lot: { number: 17, of: 180 },
  sold: 16,
  bids: 1412,
  bidders: 324,
  hammer: "£213k",
  href: "#sale",
  consoleHref: "#console",
};

const ART: LiveSale = {
  id: "a",
  title: "Modern and Contemporary Art, Part II, with a very long title that has to wrap",
  department: "Art",
  cover: null,
  lot: { number: 3, of: 90 },
  sold: 2,
  bids: 88,
  bidders: 40,
  hammer: "£4.86m",
  href: "#sale",
  consoleHref: "#console",
};

const BOOKS: LiveSale = {
  id: "b",
  title: "Rare Books",
  department: "Books",
  cover: null,
  firstLotClosesAt: after(0, 48),
  bids: 31,
  bidders: 12,
  closesFrom: "14:33 GMT",
  href: "#sale",
  consoleHref: "#console",
};

const RETRY = (
  <button type="button" className="staff-focus font-medium underline">
    Try again
  </button>
);

export function SheetLiveSales() {
  return (
    <KitSection
      id="kit-live-sales"
      title="LiveSaleBanner"
      description="Sales that are live now, busiest first, up to three; a fourth becomes a link to the saleroom. The wording follows the clock: hours and minutes before the first lot, seconds in the final hour, then the lot that is closing. The hammer appears only for people who may see money, and Open console only when the viewer may open the console: that is set once on the banner, so every row has the same actions and the figures stay in one column. The dots pulse every 2 seconds and hold still under reduced motion."
    >
      <KitState label="One sale, before the first lot closes">
        <LiveSaleBanner sales={[WATCHES]} now={CLOCK} Link={Link} canOpenConsole />
      </KitState>
      <KitState label="Closing: a lot is closing now, and seconds in the final hour">
        <LiveSaleBanner sales={[WINE, BOOKS, ART]} now={CLOCK} Link={Link} canOpenConsole />
      </KitState>
      <KitState label="Without console access: every row is View sale only, figures in the same column">
        <LiveSaleBanner sales={[WINE, BOOKS, ART]} now={CLOCK} Link={Link} />
      </KitState>
      <KitState label="Four live sales: the busiest three and a link">
        <LiveSaleBanner
          sales={[WINE, WATCHES, ART, BOOKS]}
          now={CLOCK}
          Link={Link}
          canOpenConsole
          saleroomHref="#saleroom"
        />
      </KitState>
      <KitState label="Without saleroom access: the quiet line">
        <LiveSaleBanner variant="quiet" sales={[WATCHES]} now={CLOCK} Link={Link} />
      </KitState>
      <KitState label="Loading">
        <LiveSaleBanner sales={[]} now={CLOCK} Link={Link} state="loading" />
      </KitState>
      <KitState label="Quiet line, loading: one line tall">
        <LiveSaleBanner sales={[]} now={CLOCK} Link={Link} state="loading" variant="quiet" />
      </KitState>
      <KitState label="Quiet line, failed: one line tall">
        <LiveSaleBanner
          sales={[]}
          now={CLOCK}
          Link={Link}
          state="error"
          variant="quiet"
          retry={RETRY}
        />
      </KitState>
      <KitState label="Failed">
        <LiveSaleBanner
          sales={[]}
          now={CLOCK}
          Link={Link}
          state="error"
          saleroomHref="#saleroom"
          retry={RETRY}
        />
      </KitState>
    </KitSection>
  );
}

const NOW = CLOCK;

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
      <KitState label="Loading">
        <AgendaTimeline events={[]} now={NOW} Link={Link} state="loading" />
      </KitState>
      <KitState label="Failed">
        <AgendaTimeline events={[]} now={NOW} Link={Link} state="error" retry={RETRY} />
      </KitState>
      <KitState label="Some events could not load">
        <AgendaTimeline events={DAY.slice(1, 6)} now={NOW} Link={Link} partial retry={RETRY} />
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
      <KitState label="With a toolbar: a filter and an action">
        <ProgressList
          title="Sales"
          toolbar={
            <>
              <select
                aria-label="Department"
                defaultValue="all"
                className="h-8 rounded-md border px-2 text-sm"
              >
                <option value="all">All departments</option>
                <option value="wine">Wine</option>
              </select>
              <a href="#new-sale" className="text-sm font-medium underline">
                New sale
              </a>
            </>
          }
        >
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
        </ProgressList>
      </KitState>
      <KitState label="Empty, for someone who can create sales">
        <ProgressList title="Sales" canCreate createHref="#new-sale" Link={Link} />
      </KitState>
      <KitState label="Empty, for someone who cannot">
        <ProgressList title="Sales" Link={Link} />
      </KitState>
      <KitState label="Loading">
        <ProgressList title="Sales" state="loading" />
      </KitState>
      <KitState label="Failed">
        <ProgressList title="Sales" state="error" listHref="#sales" retry={RETRY} Link={Link} />
      </KitState>
    </KitSection>
  );
}
