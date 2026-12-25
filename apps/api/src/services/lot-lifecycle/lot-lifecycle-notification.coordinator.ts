import type { ILotEndedSellerNotice } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { stageClosingSoonRows } from "@auction/domain";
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
    const { cache, watchlist, notificationDispatcher } = this;
    await stageClosingSoonRows({
      lots: almostEnding,
      claimLot: async (lot) => {
        const cacheKey = `endingSoonLot:${lot.id}`;
        if (await cache.get(cacheKey)) return false;
        await cache.set(cacheKey, "1", 7200);
        return true;
      },
      audienceOf: async (lot) => ({
        bidderAccounts: new Map(
          (await bids.listDistinctBidderAccounts(lot.id)).map((b) => [b.userId, b.legalEntityId]),
        ),
        watchers: await watchlist.listUserIdsForLot(lot.id),
      }),
      stageRow: async ({ lot, userId, account, closingSoon }) => {
        const row =
          account === undefined
            ? this.notificationFactory.createWatchlistEndingSoon(lot, userId)
            : this.notificationFactory.createEndingSoon(lot, userId, account);
        const payload = notificationRowToPayload(row);
        await notificationDispatcher.dispatch(userId, {
          ...payload,
          meta: { ...payload.meta, closingSoon },
        });
      },
    });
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
