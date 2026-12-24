import type { ILotEndedSellerNotice } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { groupClosingSoonRuns } from "@auction/domain";
import type { LotCloseOutcome } from "@auction/lot-lifecycle-app";
import type { ISaleRepository } from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { IWatchlistRepository } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { computeLotCheckoutPricing } from "../../lib/lot-checkout-pricing.js";
import type { ICacheProvider } from "../interfaces/cache.js";
import type { INotificationOutboxService } from "../interfaces/notification-outbox.js";
import type { ILotNotificationSender, ILotOpenedNotifier } from "../interfaces/notifications.js";
import { notificationRowToPayload } from "../notification-payload.js";
import type { NotificationDispatcher } from "../notification.dispatcher.js";
import type { NotificationFactory } from "../notification.factory.js";

export class LotLifecycleNotificationCoordinator {
  constructor(
    private readonly repos: IRepositoryFactory,
    private readonly watchlist: IWatchlistRepository | null,
    private readonly cache: ICacheProvider | null,
    private readonly notificationDispatcher: NotificationDispatcher | null,
    private readonly notificationFactory: NotificationFactory,
    private readonly lotNotifications: ILotNotificationSender | null,
    private readonly notificationOutbox: INotificationOutboxService | null,
    private readonly saleRepo: ISaleRepository | null,
    private readonly sellerNotice: ILotEndedSellerNotice,
    private readonly lotOpened: ILotOpenedNotifier,
  ) {}

  async notifyLotOpened(a: Lot): Promise<void> {
    await this.runBestEffort("notifyLotOpened", () => this.lotOpened.notifyLotOpened(a));
  }

  async notifyWatchlistStarting(a: Lot): Promise<void> {
    if (!this.watchlist || !this.notificationDispatcher) return;
    const watchers = await this.watchlist.listUserIdsForLot(a.id);
    for (const uid of watchers) {
      await this.notificationDispatcher.dispatch(
        uid,
        notificationRowToPayload(this.notificationFactory.createWatchlistStarting(a, uid)),
      );
    }
  }

  async notifyEndingSoonBuckets(now: Date): Promise<void> {
    if (!this.notificationDispatcher || !this.cache || !this.watchlist) return;
    const lots = this.repos.root.lot;
    const bids = this.repos.root.bid;
    const windowStart = new Date(now.getTime() + 59 * 60_000);
    const windowEnd = new Date(now.getTime() + 61 * 60_000);
    const almostEnding = await lots.findActiveByEndTimeBetween(windowStart, windowEnd);
    // Lots first, then rows: a person with several lots closing in this run gets each row marked
    // with the whole list, so the closing-soon email can list them together.
    const staged: {
      lot: Lot;
      accounts: Map<string, string>;
      recipients: Map<string, string | null>;
    }[] = [];
    for (const a of almostEnding) {
      const cacheKey = `endingSoonLot:${a.id}`;
      const sent = await this.cache.get(cacheKey);
      if (sent) continue;
      await this.cache.set(cacheKey, "1", 7200);
      const accounts = new Map(
        (await bids.listDistinctBidderAccounts(a.id)).map((b) => [b.userId, b.legalEntityId]),
      );
      const watchers = await this.watchlist.listUserIdsForLot(a.id);
      // Bidders first (with their account), then watchers who have not bid.
      const recipients = new Map<string, string | null>(accounts);
      for (const uid of watchers) if (!recipients.has(uid)) recipients.set(uid, null);
      staged.push({ lot: a, accounts, recipients });
    }
    const runs = groupClosingSoonRuns(
      staged.map(({ lot, recipients }) => ({ lotId: lot.id, closeAt: lot.endTime, recipients })),
    );
    for (const { lot: a, accounts, recipients } of staged) {
      for (const uid of recipients.keys()) {
        const account = accounts.get(uid);
        const row =
          account === undefined
            ? this.notificationFactory.createWatchlistEndingSoon(a, uid)
            : this.notificationFactory.createEndingSoon(a, uid, account);
        const payload = notificationRowToPayload(row);
        await this.notificationDispatcher.dispatch(uid, {
          ...payload,
          meta: {
            ...payload.meta,
            closingSoon: runs.get(uid) ?? { runLotIds: [a.id], accountByLot: {} },
          },
        });
      }
    }
  }

  async stageLotCloseNotificationsInTransaction(params: {
    lot: Lot;
    winnerId: string | null;
    bid: import("@auction/persistence/interfaces").IBidRepository;
    tx: Database;
  }): Promise<void> {
    if (!this.notificationOutbox) return;

    let hammerPrice: string | undefined;
    if (params.winnerId) {
      const sale = params.lot.saleId ? await this.saleRepo?.findById(params.lot.saleId) : null;
      const pricing = computeLotCheckoutPricing(params.lot, sale ?? null);
      hammerPrice = pricing.hammerMajor;
      await this.notificationOutbox.stageDispatch(
        {
          userId: params.winnerId,
          payload: notificationRowToPayload(
            this.notificationFactory.createWon(params.lot, params.winnerId, {
              hammerPrice: pricing.hammerMajor,
              totalDue: pricing.totalMajor,
            }),
          ),
          idempotencyKey: `lot_won:${params.lot.id}:${params.winnerId}`,
        },
        params.tx,
      );
    }

    // The consignor learns the outcome, sold or unsold, whether or not anyone bid.
    const outbox = this.notificationOutbox;
    await this.sellerNotice.stage({
      lot: params.lot,
      ...(hammerPrice ? { hammerPrice } : {}),
      tx: params.tx,
      stageRow: (input, tx) => outbox.stageDispatch(input, tx),
    });

    const bidders = await params.bid.listDistinctBidderAccounts(params.lot.id);
    for (const { userId: uid, legalEntityId } of bidders) {
      if (uid === params.winnerId) continue;
      await this.notificationOutbox.stageDispatch(
        {
          userId: uid,
          payload: notificationRowToPayload(
            params.winnerId
              ? this.notificationFactory.createLost(params.lot, uid, legalEntityId)
              : this.notificationFactory.createUnsold(params.lot, uid, legalEntityId),
          ),
          idempotencyKey: `lot_lost:${params.lot.id}:${uid}`,
        },
        params.tx,
      );
    }
  }

  async notifyBiddersAfterLotClose(a: Lot, outcome: LotCloseOutcome): Promise<void> {
    if (outcome.voided) return;

    if (this.lotNotifications) {
      const lotNotifications = this.lotNotifications;
      await this.runBestEffort("notifyLotEnded", () =>
        lotNotifications.notifyLotEnded(a, outcome.winningBid, {
          trigger: outcome.trigger,
          hadBids: outcome.hadBids,
          voided: outcome.voided,
        }),
      );
    }
  }

  private async runBestEffort(label: string, fn: () => void | Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      console.error(`[LotLifecycleNotificationCoordinator] ${label} failed`, err);
    }
  }
}
