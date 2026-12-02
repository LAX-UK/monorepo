import { type LotPageView, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { lotFactsLine } from "@/lib/lot-page/lot-details";
import { formatLotMoney } from "@/lib/lot-page/lot-money";
import type { LotInfoRow } from "@/lib/lot-page/lot-time-rows";
import { NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { classifyLotLifecycle } from "@/lib/lot/lot-lifecycle";
import { type LotLifecycleKind, lotLifecycleCopy, lotPriceHasBids } from "@auction/domain";
import type { LotQuickLookPriceFacts, LotQuickLookVM } from "./types";

/** Lifecycles an in-room-only sale uses while its lot is not yet closed. */
function inRoomLifecycle(vm: LotQuickLookVM, kind: LotLifecycleKind): LotLifecycleKind {
  if (!vm.inRoom) return kind;
  if (vm.status === "active") return "inRoomLive";
  if (vm.status === "scheduled") return "inRoomUpcoming";
  return kind;
}

/**
 * The lot's lifecycle as the lot page names it. The quick look knows only the lot's status and
 * times, so it asks the same classifier the page and the cards use rather than keep its own.
 */
export function quickLookLifecycle(vm: LotQuickLookVM, now: Date): LotLifecycleKind {
  const { kind } = classifyLotLifecycle(
    {
      id: vm.id,
      status: vm.status,
      winnerId: null,
      hasWinner: vm.hasWinner,
      resultPending: vm.resultPending,
      currentPrice: vm.price?.current ?? "0",
      startTime: vm.startTime ?? null,
      endTime: vm.endTime ?? null,
    },
    null,
    now.getTime(),
  );
  return inRoomLifecycle(vm, kind);
}

function nextBidRow(vm: LotQuickLookVM, lifecycle: LotLifecycleKind): LotInfoRow | null {
  const next = vm.price?.nextBid;
  // An in-room lot takes no web bid, so it has no next bid to show.
  if (vm.inRoom || !next || !lotLifecycleCopy(lifecycle).biddingOpen) return null;
  return {
    label: "Next bid",
    value: formatLotMoney(next, vm.price?.currency),
    sub: null,
    tone: "calm",
    clock: false,
  };
}

/** Stands in when a source gave no raw figures: the badge and time row still come from the page. */
const NO_PRICE_FACTS: LotQuickLookPriceFacts = {
  starting: "0",
  current: "0",
  estimate: null,
  bidCount: 0,
  nextBid: null,
};

/** The bid line the page builds from a count the quick look does not have: "1 bid" would be invented. */
const INVENTED_BID_LINE = /^1 bid(?: · |$)/;

function withoutInventedBidCount(view: LotPageView): LotPageView {
  const { subLine } = view.price;
  if (!subLine || !INVENTED_BID_LINE.test(subLine)) return view;
  return { ...view, price: { ...view.price, subLine: null } };
}

/**
 * The lot page's own view of this lot (badge, headline, estimate and time rows), built by the
 * page's builder from the figures the quick look has. `null` for a lot run on ATG, which has no
 * LAX clock or status to show. Without raw figures only the badge and the time row are meaningful;
 * the price block then falls back to the text the source printed.
 */
export function quickLookPageView(vm: LotQuickLookVM, now: Date): LotPageView | null {
  if (vm.external) return null;
  const price = vm.price ?? NO_PRICE_FACTS;
  const lifecycle = quickLookLifecycle(vm, now);
  const sold = lifecycle === "endedSold";
  const endsMs = vm.endTime ? Date.parse(vm.endTime) : Number.NaN;
  const startsMs = vm.startTime ? Date.parse(vm.startTime) : Number.NaN;
  const target = lifecycle === "scheduled" || lifecycle === "inRoomUpcoming" ? startsMs : endsMs;
  const built = buildLotPageView({
    lifecycle,
    now,
    msLeft: Number.isFinite(target) ? target - now.getTime() : null,
    startsAt: vm.startTime ?? null,
    endsAt: vm.endTime ?? null,
    amounts: {
      starting: price.starting,
      current: price.current,
      hammer: sold ? price.current : null,
      soldForWithPremium: null,
    },
    estimate: price.estimate,
    // Unknown count: the presenter still needs to know whether there are bids (headline label and
    // amount), so it gets 1 or 0, and the count it would print is dropped below.
    bidCount:
      price.bidCount ??
      (lotPriceHasBids({ currentPrice: price.current, startingPrice: price.starting }) ? 1 : 0),
    reserve: "none",
    nextBid: price.nextBid,
    extendedByMs: null,
    saleroom: null,
    signedIn: false,
    viewer: NO_LOT_VIEWER,
  });
  const view = price.bidCount === null ? withoutInventedBidCount(built) : built;
  const extra = nextBidRow(vm, lifecycle);
  if (!extra) return view;
  // The facts read estimate, next bid, then the clock, as the card's grid does.
  const [facts, clocks] = [view.rows.filter((row) => !row.clock), view.rows.filter((r) => r.clock)];
  return { ...view, rows: [...facts, extra, ...clocks] };
}

/** The medium is shown in the facts line; a description is kept only when it says something else. */
export function distinctDescription(
  medium: string | null | undefined,
  description: string | null | undefined,
): string | null {
  const text = description?.trim();
  if (!text) return null;
  return text.toLowerCase() === medium?.trim().toLowerCase() ? null : text;
}

/** "Woodblock print, ink and colour on paper · 25 × 37 cm": the lot page's own facts line. */
export function quickLookFactsLine(vm: LotQuickLookVM): string | null {
  return lotFactsLine({ medium: vm.medium ?? null, dimensions: vm.dimensions ?? null });
}
