import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { atgHammerText } from "@/lib/catalog/atg-lot-line";
import { atgLotResultIn } from "@/lib/catalog/atg-lot-result";
import { formatAtgDay, formatAtgMoment } from "@/lib/catalog/atg-moment";
import {
  ATG_ESTIMATE_LABEL,
  ATG_LOT_CLOSED_LABEL,
  ATG_ON_LABEL,
  ATG_SALE_PILL,
  ATG_STARTING_BID_LABEL,
  ATG_WATCH_CLOSING_LABEL,
} from "@/lib/catalog/atg-public-copy";
import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import type { WatchlistWithLotRow } from "@/lib/data/dto/dashboard-dtos";
import {
  formatEstimateRangeShort,
  formatWholeMoney,
  lotChargeCurrency,
} from "@/lib/format-currency";
import type { AtgSalePhase } from "@auction/domain";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
import type { Lot } from "@auction/types";
import type { StatusBadgeShape, StatusBadgeTone } from "@auction/ui/lax/status-badge";

const PARTNER = SALE_PLATFORM_WORDS.atg;

export type WatchedRowAtgSale = NonNullable<WatchlistWithLotRow["atgSale"]>;

/** What a watched partner-sale lot's row says. It never carries a LAX price or a clock. */
export type WatchedAtgLotView = {
  standing: { label: string; tone: StatusBadgeTone; shape: StatusBadgeShape };
  moment: string;
  /** Null when the sale's facts could not be read: no figure rather than a LAX price. */
  figure: { value: string; label: string } | null;
  /** The words of the link to the partner, while bidding is still to come or on. */
  linkLabel: string | null;
  ended: boolean;
  /** False once the public catalogue stops showing the sale: its lot page is gone. */
  reachable: boolean;
};

const badge = (label: string, shape: StatusBadgeShape = "ring") =>
  ({ label, tone: "neutral", shape }) as const;

const noFigure = (label: string) => ({ value: "–", label });

/** The estimate, else the starting bid: the catalogue's figures, never a bid. */
function catalogueFigure(lot: Lot): { value: string; label: string } {
  const estimate = lot.marketingDetails?.estimate;
  return estimate
    ? { value: formatEstimateRangeShort(estimate), label: ATG_ESTIMATE_LABEL.toLowerCase() }
    : {
        value: formatWholeMoney(lot.startingPrice, lotChargeCurrency(lot)),
        label: ATG_STARTING_BID_LABEL.toLowerCase(),
      };
}

type OpenPhase = Extract<AtgSalePhase, "before" | "live" | "closing">;

/** An open lot's words, by where its sale stands. */
const OPEN: Record<
  OpenPhase,
  {
    standing: WatchedAtgLotView["standing"];
    linkLabel: string;
    moment: (lot: Lot, closesFrom: Date, now: Date) => string;
  }
> = {
  before: {
    standing: badge(ATG_ON_LABEL),
    linkLabel: PARTNER.register,
    moment: (lot, _closesFrom, now) => `opens ${formatAtgDay(lot.startTime, now)}`,
  },
  live: {
    standing: badge(ATG_SALE_PILL.live.label, "dot"),
    linkLabel: PARTNER.bid,
    moment: (_lot, closesFrom, now) => `${PARTNER.closesFrom} ${formatAtgMoment(closesFrom, now)}`,
  },
  closing: {
    standing: badge(ATG_SALE_PILL.closing.label, "dot"),
    linkLabel: ATG_WATCH_CLOSING_LABEL,
    moment: () => PARTNER.closingOn,
  },
};

const UNREADABLE: WatchedAtgLotView = {
  standing: badge(ATG_ON_LABEL),
  moment: "",
  figure: null,
  linkLabel: null,
  ended: false,
  reachable: true,
};

/**
 * The sale is hidden from the public catalogue. Read when asked for, not when the module loads,
 * so the shared word stays inlined and lot pages carry no extra export.
 */
function noLongerShown(): WatchedAtgLotView {
  return {
    standing: badge(ATG_LOT_CLOSED_LABEL),
    moment: "this sale is no longer shown",
    // The row has no result for this lot; whatever it was is the partner's to tell.
    figure: noFigure(PARTNER.resultOn),
    linkLabel: null,
    ended: true,
    reachable: false,
  };
}

/** A watched lot whose sale is on the partner platform, as its row in Watching reads. */
export function watchedAtgLot(lot: Lot, sale: WatchedRowAtgSale, now: Date): WatchedAtgLotView {
  if (sale.listing === "no_longer_shown") return noLongerShown();
  if (sale.listing === "unreadable" || !isAtgRunLot(lot)) return UNREADABLE;
  const phase = atgSalePhase(sale, now);
  if (!phase) return UNREADABLE;
  const result = atgLotResultIn(lot, phase);
  if (result.kind === "open") {
    // Once the sale has finished or ended no lot reads as open, so the phase is one of these.
    const open = OPEN[phase as OpenPhase];
    return {
      standing: open.standing,
      moment: open.moment(lot, sale.endTime, now),
      figure: catalogueFigure(lot),
      linkLabel: open.linkLabel,
      ended: false,
      reachable: true,
    };
  }
  const done = {
    moment: `closed ${formatAtgDay(lot.endTime, now)}`,
    linkLabel: null,
    ended: true,
    reachable: true,
  };
  const noResult = noFigure(phase === "ended" ? PARTNER.resultOn : "results to follow");
  switch (result.kind) {
    case "closed":
      return { ...done, standing: badge(ATG_LOT_CLOSED_LABEL), figure: noResult };
    case "sold": {
      const hammer = atgHammerText(result, lot);
      return {
        ...done,
        standing: badge(PARTNER.sold),
        figure: hammer ? { value: hammer, label: "hammer price" } : noFigure(PARTNER.resultOn),
      };
    }
    case "not_sold":
      return { ...done, standing: badge("Not sold"), figure: noFigure("not sold") };
  }
}
