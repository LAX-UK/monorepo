import { LONDON_TIME_ZONE, dayKey, toDate } from "@auction/datetime";
import {
  type HybridOtherWays,
  type InRoomAction,
  type InRoomTelephoneState,
  type LotBadgeCopy,
  type LotEstimate,
  type LotLifecycleKind,
  type PriceBlockInput,
  type PriceBlockVM,
  type ResolvedLotAction,
  buildPriceBlock,
  lotLifecycleCopy,
  resolveHybridOtherWays,
  resolveInRoomAction,
  resolveLotAction,
} from "@auction/domain";
import { LOT_ACTION_SURFACE, type LotActionSurface } from "./lot-action-surface";
import { formatLotMoney } from "./lot-money";
import { formatLotDay } from "./lot-page-dates";
import { LOT_SECTIONS, type LotSections } from "./lot-page-sections";
import { type LotInfoRow, TIME_ROW_BUILDERS } from "./lot-time-rows";
import type { LotViewerView } from "./lot-viewer";
import type { RoomStripView } from "./room-strip";

/** What the viewer has done on an in-room-only sale; absent until the page reads it. */
export type InRoomViewerInput = {
  identityVerified: boolean;
  /** The ceiling of their absentee bid on this lot. */
  absenteeMax: string | null;
  telephone: InRoomTelephoneState;
};

const NO_IN_ROOM_VIEWER: InRoomViewerInput = {
  identityVerified: true,
  absenteeMax: null,
  telephone: "none",
};

export type LotPageViewInput = {
  lifecycle: LotLifecycleKind;
  now: Date;
  /** Until the lot opens or closes; `null` when no clock applies. */
  msLeft: number | null;
  startsAt: string | null;
  endsAt: string | null;
  /** The zone of the lot's sale, which its times are quoted in; London when the lot has no sale. */
  timeZone?: string;
  amounts: PriceBlockInput["amounts"];
  estimate: LotEstimate | null;
  bidCount: number;
  /** `false` when `bidCount` only says whether there are bids; no count is then printed. */
  bidCountKnown?: boolean;
  /**
   * ISO 4217 code bids and charges are in (`lotChargeCurrency`): the headline, next bid and
   * premium. The platform default when left out.
   */
  chargeCurrency?: string;
  /**
   * ISO 4217 code the catalogue gives the estimate in. Only the estimate keeps its own currency;
   * bids and charges are always in the lot's charge currency. The platform default when left out.
   */
  estimateCurrency?: string;
  reserve: PriceBlockInput["reserve"];
  nextBid: string | null;
  extendedByMs: number | null;
  /** How many late bids have extended the lot; zero when it has not been. */
  extensions?: number;
  saleroom: PriceBlockInput["saleroom"];
  /** The room strip for a sale that is live; left out where the lot has no room. */
  roomStrip?: RoomStripView | null;
  signedIn: boolean;
  viewer: LotViewerView;
  /**
   * The viewer's standing on a sale with a room: an in-room-only sale uses it for its lifecycles,
   * a hybrid one for its telephone line. Absent until the page has read it.
   */
  inRoomViewer?: InRoomViewerInput;
  /** The lot is in a hybrid sale: online bidding and a room, so a telephone line is another way in. */
  hybrid?: boolean;
};

export type LotPageView = {
  lifecycle: LotLifecycleKind;
  badge: LotBadgeCopy;
  /** The lot has no price to show and no sale to take part in. */
  withdrawn: boolean;
  price: PriceBlockVM;
  /** Facts beside the headline: the estimate, then the time. */
  rows: LotInfoRow[];
  action: ResolvedLotAction;
  actionSurface: LotActionSurface;
  /** The absentee and telephone steps of an in-room-only sale; `null` for every other lot. */
  inRoom: InRoomAction | null;
  /** The telephone line under a hybrid lot's online bid; `null` for every other lot. */
  otherWays: HybridOtherWays | null;
  /** The strip in the price box while the sale is live; `null` before and after. */
  roomStrip: RoomStripView | null;
  sections: LotSections;
  /** Until the lot opens or closes; `null` when no clock applies. */
  msLeft: number | null;
};

/** The lifecycles of an in-room-only sale, whose action area is the in-room one. */
const IN_ROOM_LIFECYCLES: ReadonlySet<LotLifecycleKind> = new Set([
  "inRoomUpcoming",
  "inRoomLive",
  "inRoomOnBlock",
]);

type BadgeLabel = (input: LotPageViewInput) => string | null;

/** Badge words that depend on the lot's own times; the rest come from the lifecycle table. */
const BADGE_LABEL: Partial<Record<LotLifecycleKind, BadgeLabel>> = {
  scheduled: ({ startsAt, now, timeZone = LONDON_TIME_ZONE }) =>
    startsAt ? `Opens ${formatLotDay(startsAt, now, timeZone)}` : null,
  // The sale day, or "Today" once it is the sale day: the room is where the lot is bid on.
  inRoomUpcoming: ({ startsAt, now, timeZone = LONDON_TIME_ZONE }) => {
    const start = toDate(startsAt);
    if (!startsAt || !start) return null;
    const day =
      dayKey(start, timeZone) === dayKey(now, timeZone)
        ? "Today"
        : formatLotDay(startsAt, now, timeZone);
    return `In the room · ${day}`;
  },
};

function badgeOf(input: LotPageViewInput): LotBadgeCopy {
  const base = lotLifecycleCopy(input.lifecycle).badge;
  const label = BADGE_LABEL[input.lifecycle]?.(input) ?? base.label;
  return { ...base, label };
}

function estimateRow(input: LotPageViewInput, price: PriceBlockVM): LotInfoRow | null {
  const { estimate } = input;
  // A lot with no price to show (withdrawn, cancelled) shows no figures at all.
  if (!estimate || price.label === "Estimate") return null;
  if (lotLifecycleCopy(input.lifecycle).headline === "none") return null;
  const text = `${formatLotMoney(estimate.low, input.estimateCurrency)}–${formatLotMoney(estimate.high, input.estimateCurrency)}`;
  // The fact line already says it for an upcoming lot.
  if (price.subLine?.includes(text)) return null;
  return { label: "Estimate", value: text, sub: null, tone: "calm", clock: false };
}

function priceInputOf(input: LotPageViewInput): PriceBlockInput {
  const { viewer } = input;
  return {
    lifecycle: input.lifecycle,
    amounts: input.amounts,
    estimate: input.estimate,
    bidCount: input.bidCount,
    ...(input.bidCountKnown === false ? { bidCountKnown: false } : {}),
    reserve: input.reserve,
    nextBid: input.nextBid,
    extendedByMs: input.extendedByMs,
    saleroom: input.saleroom,
    signedIn: input.signedIn,
    registrationRequired: viewer.registrationRequired,
    viewer,
    purchase: viewer.purchase,
    agentLimitLeft: viewer.agentLimitLeft,
    format: {
      money: (amount) => formatLotMoney(amount, input.chargeCurrency),
      estimate: (amount) => formatLotMoney(amount, input.estimateCurrency),
      date: (iso) => formatLotDay(iso, input.now, input.timeZone ?? LONDON_TIME_ZONE),
    },
  };
}

/**
 * Everything the lot template shows, decided from the domain: the badge, the price block, the
 * facts beside it, the one primary action and which secondary parts apply. Pure, so each
 * lifecycle and bidder state is a test, and the components only draw what this returns.
 */
export function buildLotPageView(input: LotPageViewInput): LotPageView {
  const price = buildPriceBlock(priceInputOf(input));
  const timeRow = TIME_ROW_BUILDERS[input.lifecycle]({
    msLeft: input.msLeft,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    now: input.now,
    extendedByMs: input.extendedByMs,
    extensions: input.extensions ?? 0,
    timeZone: input.timeZone ?? LONDON_TIME_ZONE,
  });
  const rows = [estimateRow(input, price), timeRow].filter(
    (row): row is LotInfoRow => row !== null,
  );
  const action = resolveLotAction({
    lifecycle: input.lifecycle,
    signedIn: input.signedIn,
    registrationRequired: input.viewer.registrationRequired,
    registration: input.viewer.registration,
    position: input.viewer.position,
    purchaseStatus: input.viewer.purchase?.status ?? null,
  });
  const inRoomViewer = input.inRoomViewer ?? NO_IN_ROOM_VIEWER;
  return {
    lifecycle: input.lifecycle,
    badge: badgeOf(input),
    withdrawn: input.lifecycle === "withdrawn" || input.lifecycle === "cancelled",
    price,
    rows,
    action,
    actionSurface: LOT_ACTION_SURFACE[action],
    inRoom: IN_ROOM_LIFECYCLES.has(input.lifecycle)
      ? resolveInRoomAction({
          lifecycle: input.lifecycle,
          saleStarted: input.msLeft !== null && input.msLeft <= 0,
          signedIn: input.signedIn,
          registrationRequired: input.viewer.registrationRequired,
          registration: input.viewer.registration,
          identityVerified: inRoomViewer.identityVerified,
          absenteeMax: inRoomViewer.absenteeMax,
          telephone: inRoomViewer.telephone,
          format: { money: (amount) => formatLotMoney(amount, input.chargeCurrency) },
        })
      : null,
    otherWays:
      input.hybrid && input.inRoomViewer
        ? resolveHybridOtherWays({
            lifecycle: input.lifecycle,
            saleStarted: input.msLeft !== null && input.msLeft <= 0,
            signedIn: input.signedIn,
            registrationRequired: input.viewer.registrationRequired,
            registration: input.viewer.registration,
            identityVerified: input.inRoomViewer.identityVerified,
            telephone: input.inRoomViewer.telephone,
          })
        : null,
    roomStrip: input.roomStrip ?? null,
    sections: LOT_SECTIONS[input.lifecycle],
    msLeft: input.msLeft,
  };
}
