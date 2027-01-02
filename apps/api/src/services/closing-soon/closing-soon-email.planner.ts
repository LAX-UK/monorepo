import {
  type ClosingSoonSkipReason,
  bidLeadership,
  bidParty,
  closingSoonCloseAt,
  closingSoonEmailKey,
  closingSoonRunClaimKey,
  closingSoonSkipReason,
  closingSoonStanding,
  groupClosingSoonLots,
  notificationSilencedByMute,
} from "@auction/domain";
import type { RecipientClock, TemplateVarsByName } from "@auction/email";
import type {
  IBidRepository,
  IClosingSoonEmailLotRepository,
  ILotRepository,
  INotificationAccountMuteReader,
  ISaleRepository,
  IWatchlistReminderRepository,
} from "@auction/persistence/interfaces";
import type { Lot, Sale } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";
import type { IIdempotencyStore } from "../interfaces/idempotency-store.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { INotificationChannel } from "../interfaces/notification-channel.js";
import type { NotificationDeliveryPolicy } from "../notification-delivery.policy.js";
import { buildClosingSoonLot } from "./closing-soon-lot.builder.js";
import { reminderEmailWillSend } from "./reminder-email-will-send.js";

/**
 * How long a run's claim lasts. The claim only has to cover the time between the first row's
 * check and the durable record of the lots it covered; after that the record answers. Long enough
 * for the rows of a run and an outbox retry, short enough that a crash does not hold the run long.
 */
const RUN_CLAIM_TTL_SECONDS = 3_600;

export type ClosingSoonPlan =
  | { kind: "skip"; reason: ClosingSoonSkipReason }
  | {
      kind: "send";
      vars: Omit<TemplateVarsByName["lot-closing-soon"], "unsubscribeUrl" | "manageUrl">;
      /** The outbox key of the email: the key of the lot whose row claimed the run. */
      idempotencyKey: string;
      /** Every lot the email covers, to be recorded once it is queued. */
      coveredLotIds: string[];
      /** The run's claim, held by this row; release it if the email cannot be queued. */
      claimKey: string;
    };

export type ClosingSoonPlanInput = {
  userId: string;
  /** The account the alert is for; null for a watcher. */
  legalEntityId: string | null;
  /** The type of the alert row, which decides whether a mute silences it. */
  notificationType: string;
  /** The lot of the alert row being processed. */
  lotId: string;
  /** The email channel that sends the plan, which the reminder's delivery is asked of. */
  emailChannel: Pick<INotificationChannel, "channelKind" | "supports">;
  /** Every lot alerted for the person in the same run. */
  runLotIds: readonly string[];
  /** The account each lot's alert is for (null for a watcher), to apply the person's mutes. */
  accountByLot?: Readonly<Record<string, string | null>>;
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
      bids: Pick<IBidRepository, "findHighestForLot" | "listForBidderOnLots">;
      reminders: Pick<IWatchlistReminderRepository, "listForUser">;
      images: Pick<IMediaUrlResolver, "resolve">;
      /** The durable record of the lots a person was already emailed about. */
      sent: IClosingSoonEmailLotRepository;
      /** The same mute reader the dispatcher uses, so a muted lot is never led or listed. */
      mutes: INotificationAccountMuteReader;
      /** The dispatcher's own delivery rule, to know whether a reminder's email will be sent. */
      delivery: Pick<NotificationDeliveryPolicy, "wouldDeliver">;
      /** Atomic claim on a person's run (SET NX), so one row of the run sends the email. */
      claims: Pick<IIdempotencyStore, "tryClaim" | "get" | "delete">;
    },
  ) {}

  /** Records the lots an email covered, once it is queued. */
  markSent(userId: string, lotIds: readonly string[], emailKey: string): Promise<void> {
    return this.deps.sent.markCovered(userId, lotIds, emailKey);
  }

  /** Gives the run back, when the email that held it could not be queued. */
  releaseClaim(claimKey: string): Promise<void> {
    return this.deps.claims.delete(claimKey);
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
    const hourReminderLots = new Set(
      (await this.deps.reminders.listForUser(input.userId))
        .filter((r) => r.kind === "hour_before_close")
        .map((r) => r.lotId),
    );

    // The partner-sale "Closing starts today" email records its lots in this ledger too. A lot is
    // LAX's own or a partner's, so the two never claim the same one; the cost of the shared table
    // is that its rows alone do not say which email covered a lot.
    const covered = await this.deps.sent.coveredLotIds(input.userId, ids);
    const accountOf = (lotId: string): string | null =>
      input.accountByLot?.[lotId] ?? (lotId === input.lotId ? input.legalEntityId : null);
    // Read only when some lot's alert is about an account; a watcher's alert has none to mute.
    const mutedAccounts = ids.some((id) => accountOf(id) !== null)
      ? await this.deps.mutes.listMutedAccountIds(input.userId)
      : [];
    const isMuted = (lotId: string) =>
      notificationSilencedByMute(
        { type: input.notificationType, legalEntityId: accountOf(lotId) },
        mutedAccounts,
      );

    // A reminder suppresses the email only when its own email will be sent (D2). The reminder is
    // not about any account, so this is the same answer for every lot: ask once, and only if some
    // lot has an hour reminder.
    let reminderEmailSends: boolean | undefined;
    const reminderEmailWillBeSent = async (lotId: string) => {
      if (!hourReminderLots.has(lotId)) return false;
      reminderEmailSends ??= await reminderEmailWillSend(this.deps.delivery, {
        userId: input.userId,
        channel: input.emailChannel,
      });
      return reminderEmailSends;
    };

    const reasons = new Map<string, ClosingSoonSkipReason | null>();
    for (const lot of lots) {
      const sale = lot.saleId ? (sales.get(lot.saleId) ?? null) : null;
      const reason = closingSoonSkipReason(
        {
          status: lot.status,
          endTime: lot.endTime ?? null,
          extendedUntil: lot.extendedUntil,
          inRoom: isInRoom(lot, sale),
          saleRunning: sale ? sale.status === "active" || sale.status === "scheduled" : true,
          hasHourReminder: await reminderEmailWillBeSent(lot.id),
          alreadySent: covered.has(lot.id),
        },
        input.now,
      );
      // A muted lot is ineligible both to lead and to be listed: the dispatcher never delivers it.
      reasons.set(lot.id, reason ?? (isMuted(lot.id) ? "muted" : null));
    }

    const ownReason = reasons.get(input.lotId) ?? null;
    if (ownReason) return { kind: "skip", reason: ownReason };

    const eligible = [...reasons.entries()]
      .filter(([id, reason]) => reason === null && input.runLotIds.includes(id))
      .map(([id]) => byId.get(id) as Lot);
    if (!eligible.some((l) => l.id === input.lotId)) eligible.push(own);
    const ranked = groupClosingSoonLots(
      eligible.map((lot) => ({
        lot,
        closeAt: closingSoonCloseAt(lot) as Date,
      })),
    );

    // One row of the run speaks for the whole list: the first row that gets here claims it, so a
    // row the dispatcher silenced (it never reaches the channel) can never be the one that was
    // counted on. Rows that lose the claim have nothing left to send.
    const claimKey = closingSoonRunClaimKey(input.userId, [...ids]);
    const claimOwner = closingSoonEmailKey(input.lotId, input.userId);
    // The claim names the row that holds it. If this row's own earlier attempt crashed before the
    // email was queued, its retry finds its own name on the claim and carries on; any other row
    // finds someone else's and has nothing to send.
    if (!(await this.deps.claims.tryClaim(claimKey, RUN_CLAIM_TTL_SECONDS, claimOwner))) {
      if ((await this.deps.claims.get(claimKey)) !== claimOwner) {
        return { kind: "skip", reason: "grouped" };
      }
    }
    try {
      const listedIds = ranked.listed.map(({ lot }) => lot.id);
      const history = await this.deps.bids.listForBidderOnLots(input.userId, listedIds);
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
              // The same member leading through another of their own accounts still leads.
              leads:
                bidLeadership(bidParty(leader), {
                  userId: input.userId,
                  legalEntityId: input.legalEntityId,
                }) !== "none",
            }),
          }),
        );
      }

      return {
        kind: "send",
        vars: {
          lots: rows,
          ...(ranked.moreCount ? { moreCount: ranked.moreCount } : {}),
          ...(input.clock.zoneNote ? { zoneNote: input.clock.zoneNote } : {}),
        },
        idempotencyKey: claimOwner,
        // The lots counted in "and N more" are covered too: a lot already told is never listed again.
        coveredLotIds: [...listedIds, ...ranked.more.map(({ lot }) => lot.id)],
        claimKey,
      };
    } catch (err) {
      // A failed release must not hide the error that matters: log it and rethrow the original.
      try {
        await this.deps.claims.delete(claimKey);
      } catch (releaseErr) {
        console.error("[closing-soon-email] could not release the run claim", {
          lotId: input.lotId,
          error: releaseErr,
        });
      }
      throw err;
    }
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
