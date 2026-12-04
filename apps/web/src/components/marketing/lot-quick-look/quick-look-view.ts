import { type LotPageView, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { lotFactsLine } from "@/lib/lot-page/lot-details";
import { formatLotMoney } from "@/lib/lot-page/lot-money";
import type { LotInfoRow } from "@/lib/lot-page/lot-time-rows";
import { NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { SERVER_CLOSE_OPTIONS, classifyLotLifecycle } from "@/lib/lot/lot-lifecycle";
import { PLATFORM_DEFAULT_CURRENCY } from "@/lib/money/currency";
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
  // An ended lot whose payload gave no result is neither sold nor passed: only "Ended" is true.
  if (vm.status === "ended" && vm.hasWinner === undefined && vm.resultPending !== true) {
    return "endedPending";
  }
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
    // The device clock never declares a result: a lot past its end that the server has not closed
    // is "Closing…", as on the lot page.
    SERVER_CLOSE_OPTIONS,
  );
  return inRoomLifecycle(vm, kind);
}

function nextBidRow(vm: LotQuickLookVM, lifecycle: LotLifecycleKind): LotInfoRow | null {
  const next = vm.price?.nextBid;
  // An in-room lot takes no web bid, so it has no next bid to show.
  if (vm.inRoom || !next || !lotLifecycleCopy(lifecycle).biddingOpen) return null;
  return {
    label: "Next bid",
    value: formatLotMoney(next, vm.price?.chargeCurrency),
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
  chargeCurrency: PLATFORM_DEFAULT_CURRENCY,
};

/**
 * The lot page's own view of this lot (badge, headline, estimate and time rows), built by the
 * page's builder from the figures the quick look has, with its times quoted in the lot's sale zone
 * (`vm.timeZone`). `null` for a lot run on ATG, which has no LAX clock or status to show, and for
 * a lot whose status is not known yet (`pending`), which states none. Without raw figures only the
 * badge and the time row are meaningful; the price block then falls back to the text the source
 * printed.
 */
export function quickLookPageView(vm: LotQuickLookVM, now: Date): LotPageView | null {
  if (vm.external || vm.pending) return null;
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
    ...(vm.timeZone ? { timeZone: vm.timeZone } : {}),
    chargeCurrency: price.chargeCurrency,
    ...(price.estimateCurrency ? { estimateCurrency: price.estimateCurrency } : {}),
    amounts: {
      starting: price.starting,
      current: price.current,
      hammer: sold ? price.current : null,
      soldForWithPremium: sold ? (price.soldForWithPremium ?? null) : null,
    },
    estimate: price.estimate,
    // Unknown count: the presenter still needs to know whether there are bids (headline label and
    // amount), so it gets 1 or 0, and `bidCountKnown` tells it to print no count.
    bidCount:
      price.bidCount ??
      (lotPriceHasBids({ currentPrice: price.current, startingPrice: price.starting }) ? 1 : 0),
    ...(price.bidCount === null ? { bidCountKnown: false } : {}),
    reserve: "none",
    nextBid: price.nextBid,
    extendedByMs: null,
    saleroom: null,
    signedIn: false,
    viewer: NO_LOT_VIEWER,
  });
  const extra = nextBidRow(vm, lifecycle);
  if (!extra) return built;
  // The facts read estimate, next bid, then the clock, as the card's grid does.
  const [facts, clocks] = [
    built.rows.filter((row) => !row.clock),
    built.rows.filter((r) => r.clock),
  ];
  return { ...built, rows: [...facts, extra, ...clocks] };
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
