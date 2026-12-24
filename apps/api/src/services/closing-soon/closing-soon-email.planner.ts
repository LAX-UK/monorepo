import {
  type ClosingSoonSkipReason,
  bidLeadership,
  bidParty,
  closingSoonCloseAt,
  closingSoonEmailKey,
  closingSoonSkipReason,
  closingSoonStanding,
  groupClosingSoonLots,
} from "@auction/domain";
import type { RecipientClock, TemplateVarsByName } from "@auction/email";
import type {
  IBidRepository,
  ILotRepository,
  ISaleRepository,
  IWatchlistReminderRepository,
} from "@auction/persistence/interfaces";
import type { Lot, Sale } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import { buildClosingSoonLot } from "./closing-soon-lot.builder.js";

/** Remembers which lots were already emailed to a person, alone or inside a list. */
export interface IClosingSoonSentLedger {
  has(key: string): Promise<boolean>;
  mark(keys: readonly string[]): Promise<void>;
}

export type ClosingSoonPlan =
  | { kind: "skip"; reason: ClosingSoonSkipReason }
  | {
      kind: "send";
      vars: Omit<TemplateVarsByName["lot-closing-soon"], "unsubscribeUrl" | "manageUrl">;
      /** The outbox key of the email: the lead lot's key. */
      idempotencyKey: string;
      /** Every lot the email covers, to be marked sent once it is queued. */
      coveredKeys: string[];
    };

export type ClosingSoonPlanInput = {
  userId: string;
  /** The account the alert is for; null for a watcher. */
  legalEntityId: string | null;
  /** The lot of the alert row being processed. */
  lotId: string;
  /** Every lot alerted for the person in the same run. */
  runLotIds: readonly string[];
  clock: RecipientClock;
  lotUrl: (lot: Pick<Lot, "id" | "title">) => string;
  now: Date;
};

/**
 * Decides, when an alert row is processed, whether the person gets a closing-soon email and what
 * it says. Everything is read now, not when the alert was staged: the lot's close, the current
 * bid, where the person stands, and whether they set their own reminder.
 */
export class ClosingSoonEmailPlanner {
  constructor(
    private readonly deps: {
      lots: Pick<ILotRepository, "findByIds">;
      sales: Pick<ISaleRepository, "findByIds">;
      bids: Pick<IBidRepository, "findHighestForLot" | "listForBidder">;
      reminders: Pick<IWatchlistReminderRepository, "listForUser">;
      images: Pick<IMediaUrlResolver, "resolve">;
      sent: IClosingSoonSentLedger;
    },
  ) {}

  /** Marks lots as emailed, once the email is queued. */
  markSent(keys: readonly string[]): Promise<void> {
    return this.deps.sent.mark(keys);
  }

  async plan(input: ClosingSoonPlanInput): Promise<ClosingSoonPlan> {
    const ids = [...new Set([input.lotId, ...input.runLotIds])];
    const lots = await this.deps.lots.findByIds(ids);
    const byId = new Map(lots.map((l) => [l.id, l]));
    const own = byId.get(input.lotId);
    if (!own) return { kind: "skip", reason: "lot_not_open" };

    const saleIds = [...new Set(lots.map((l) => l.saleId).filter((s): s is string => !!s))];
    const sales = new Map(
      (saleIds.length ? await this.deps.sales.findByIds(saleIds) : []).map((s) => [s.id, s]),
    );
    const hourReminders = new Set(
      (await this.deps.reminders.listForUser(input.userId))
        .filter((r) => r.kind === "hour_before_close")
        .map((r) => r.lotId),
    );

    const reasons = new Map<string, ClosingSoonSkipReason | null>();
    for (const lot of lots) {
      const sale = lot.saleId ? (sales.get(lot.saleId) ?? null) : null;
      reasons.set(
        lot.id,
        closingSoonSkipReason(
          {
            status: lot.status,
            endTime: lot.endTime ?? null,
            extendedUntil: lot.extendedUntil,
            inRoom: isInRoom(lot, sale),
            saleRunning: sale ? sale.status === "active" || sale.status === "scheduled" : true,
            hasHourReminder: hourReminders.has(lot.id),
            alreadySent: await this.deps.sent.has(closingSoonEmailKey(lot.id, input.userId)),
          },
          input.now,
        ),
      );
    }

    const ownReason = reasons.get(input.lotId) ?? null;
    if (ownReason) return { kind: "skip", reason: ownReason };

    const eligible = [...reasons.entries()]
      .filter(([id, reason]) => reason === null && input.runLotIds.includes(id))
      .map(([id]) => byId.get(id) as Lot);
    if (!eligible.some((l) => l.id === input.lotId)) eligible.push(own);
    const ranked = groupClosingSoonLots(
      eligible.map((lot) => ({ lot, closeAt: closingSoonCloseAt(lot) as Date })),
    );
    const lead = ranked.listed[0]?.lot;
    // One row per run speaks for the whole list; the others have nothing to send.
    if (lead && lead.id !== input.lotId) return { kind: "skip", reason: "grouped" };

    const history = await this.deps.bids.listForBidder(input.userId, 500);
    const rows: TemplateVarsByName["lot-closing-soon"]["lots"] = [];
    for (const { lot } of ranked.listed) {
      const sale = lot.saleId ? (sales.get(lot.saleId) ?? null) : null;
      const leader = await this.deps.bids.findHighestForLot(lot.id);
      const mine = history.filter((b) => b.lotId === lot.id);
      rows.push(
        buildClosingSoonLot({
          lot,
          closeAt: closingSoonCloseAt(lot) as Date,
          saleTimeZone: sale?.timeZone,
          clock: input.clock,
          lotUrl: input.lotUrl(lot),
          imageUrl: await this.deps.images.resolve(lot.images?.[0]),
          currentBid: leader ? lot.currentPrice : null,
          yourBidAmounts: mine.map((b) => b.amount),
          standing: closingSoonStanding({
            hasBid: mine.length > 0,
            leads:
              bidLeadership(bidParty(leader), {
                userId: input.userId,
                legalEntityId: input.legalEntityId,
              }) === "same_account",
          }),
        }),
      );
    }

    const covered = ranked.listed.map(({ lot }) => lot.id);
    return {
      kind: "send",
      vars: {
        lots: rows,
        ...(ranked.moreCount ? { moreCount: ranked.moreCount } : {}),
        ...(input.clock.zoneNote ? { zoneNote: input.clock.zoneNote } : {}),
      },
      idempotencyKey: closingSoonEmailKey(input.lotId, input.userId),
      coveredKeys: covered.map((id) => closingSoonEmailKey(id, input.userId)),
    };
  }
}

/** Live saleroom lots end in the room, so they never get a "closing soon" email. */
function isInRoom(lot: Lot, sale: Sale | null): boolean {
  return (
    lot.inRoomOnly === true ||
    lot.atgSaleState !== undefined ||
    (sale !== null && isSaleroomDeliveryMode(sale.deliveryMode))
  );
}
