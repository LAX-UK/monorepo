import {
  CLOSING_SOON_LIST_MAX,
  isPartnerClosingTodayDue,
  lotPriceLine,
  partnerClosingDay,
  partnerClosingTodayEmailKey,
  partnerClosingTodayUkTime,
  partnerClosingTodayWindowEnd,
} from "@auction/domain";
import { type IEmailService, RecipientClock } from "@auction/email";
import type {
  IClosingSoonEmailLotRepository,
  ILotRepository,
  IPartnerClosingTodayReader,
  IRecipientZoneReader,
  ISaleRepository,
  IUserRepository,
  IWatchlistReminderRepository,
  PartnerClosingTodayWatch,
} from "@auction/persistence/interfaces";
import { type Lot, type Sale, lotPath, salePath } from "@auction/types";
import { parseWhiteLabelSaleLink, resolveWhiteLabelUrl } from "@auction/validators";
import { firstName } from "../../subject-export/subject-export-values.js";
import { reminderEmailWillSend } from "../closing-soon/reminder-email-will-send.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { INotificationChannel } from "../interfaces/notification-channel.js";
import type { NotificationDeliveryPolicy } from "../notification-delivery.policy.js";

/** The alert type the email counts as, so it follows the Ending soon email switch. */
const ENDING_SOON_TYPE = "watchlist_ending_soon";

export type PartnerClosingTodayRun = { sent: number; failed: number };

export interface IPartnerClosingTodayEmailJob {
  sendDue(now?: Date): Promise<PartnerClosingTodayRun>;
}

export type PartnerClosingTodayEmailJobDeps = {
  /** The email's switch; while it is off nothing is read, sent or recorded. */
  enabled: () => boolean;
  watches: IPartnerClosingTodayReader;
  /** The "closing soon" ledger: a lot is LAX's own or a partner's, so the two never share one. */
  told: Pick<IClosingSoonEmailLotRepository, "markCovered">;
  sales: Pick<ISaleRepository, "findByIds">;
  lots: Pick<ILotRepository, "findByIds">;
  users: Pick<IUserRepository, "findById">;
  zones: IRecipientZoneReader;
  reminders: Pick<IWatchlistReminderRepository, "listForUser">;
  /** The dispatcher's own delivery rule and email channel: one answer to "will this reach them". */
  delivery: Pick<NotificationDeliveryPolicy, "wouldDeliver">;
  emailChannel: Pick<INotificationChannel, "channelKind" | "supports">;
  email: Pick<IEmailService, "enqueue">;
  images: Pick<IMediaUrlResolver, "resolve">;
  links: {
    webBaseUrl: string;
    /** The partner site's configured address; unset falls back to its default. */
    partnerSiteUrl: string | null;
    changeZoneUrl: string;
    manageUrl: string;
    unsubscribeUrl: (userId: string, type: string) => string;
  };
  /** Whether signing in on the partner's site with the lax account works here. */
  signInWithAccount: boolean;
};

type PersonSale = { userId: string; sale: Sale; partnerSaleUrl: string | null; lots: Lot[] };

/**
 * Sends "Closing starts today" (or "tomorrow") once per person and sale, on the morning the sale's
 * first lot closes or, when it closes by 09:00, the morning before. The outbox key keeps a re-run from sending twice; the ledger keeps a person who was
 * told out of later runs.
 */
export class PartnerClosingTodayEmailJob implements IPartnerClosingTodayEmailJob {
  constructor(private readonly deps: PartnerClosingTodayEmailJobDeps) {}

  async sendDue(now: Date = new Date()): Promise<PartnerClosingTodayRun> {
    const run: PartnerClosingTodayRun = { sent: 0, failed: 0 };
    if (!this.deps.enabled()) return run;
    for (const due of await this.dueByPerson(now)) {
      // One person's failure must not hold back everyone after them; the next run retries it.
      try {
        if (await this.send(due, now)) run.sent += 1;
      } catch (err) {
        run.failed += 1;
        console.error("[partner-closing-today] could not send", {
          saleId: due.sale.id,
          userId: due.userId,
          error: err,
        });
      }
    }
    return run;
  }

  private async dueByPerson(now: Date): Promise<PersonSale[]> {
    const watches = await this.deps.watches.listWatches(now, partnerClosingTodayWindowEnd(now));
    if (watches.length === 0) return [];
    const sales = await this.deps.sales.findByIds([...new Set(watches.map((w) => w.saleId))]);
    const due = new Map(
      sales
        .filter((sale) => sale.endTime && isPartnerClosingTodayDue(new Date(sale.endTime), now))
        .map((sale) => [sale.id, sale]),
    );
    const dueWatches = watches.filter((w) => due.has(w.saleId));
    if (dueWatches.length === 0) return [];
    const lots = new Map(
      (await this.deps.lots.findByIds([...new Set(dueWatches.map((w) => w.lotId))])).map((lot) => [
        lot.id,
        lot,
      ]),
    );
    return groupByPersonAndSale(dueWatches, due, lots);
  }

  /** False when this person is not to be emailed. */
  private async send({ userId, sale, partnerSaleUrl, lots }: PersonSale, now: Date) {
    const wanted = await this.deps.delivery.wouldDeliver(
      userId,
      { type: ENDING_SOON_TYPE, legalEntityId: null },
      this.deps.emailChannel,
    );
    if (!wanted) return false;
    const listable = await this.withoutReminded(userId, lots);
    if (listable.length === 0) return false;
    const recipient = await this.deps.users.findById(userId);
    if (!recipient) return false;

    const key = partnerClosingTodayEmailKey(sale.id, userId);
    await this.deps.email.enqueue({
      template: "partner-closing-today",
      to: recipient.email,
      userId,
      category: "transactional",
      idempotencyKey: key,
      vars: await this.vars(userId, recipient.name, sale, partnerSaleUrl, listable, now),
    });
    await this.deps.told.markCovered(
      userId,
      listable.map((lot) => lot.id),
      key,
    );
    return true;
  }

  /** Leaves out lots whose "1 day before" reminder email reaches the person. */
  private async withoutReminded(userId: string, lots: Lot[]): Promise<Lot[]> {
    const reminded = new Set(
      (await this.deps.reminders.listForUser(userId))
        .filter((r) => r.kind === "day_before_close")
        .map((r) => r.lotId),
    );
    if (!lots.some((lot) => reminded.has(lot.id))) return lots;
    const sends = await reminderEmailWillSend(this.deps.delivery, {
      userId,
      channel: this.deps.emailChannel,
    });
    return sends ? lots.filter((lot) => !reminded.has(lot.id)) : lots;
  }

  private async vars(
    userId: string,
    name: string,
    sale: Sale,
    partnerSaleUrl: string | null,
    lots: Lot[],
    now: Date,
  ) {
    const { links } = this.deps;
    const base = links.webBaseUrl.replace(/\/$/, "");
    const site = resolveWhiteLabelUrl(links.partnerSiteUrl);
    const firstClose = new Date(sale.endTime);
    const clock = new RecipientClock(
      (await this.deps.zones.zonesFor([userId])).get(userId) ?? null,
      now,
      links.changeZoneUrl,
    );
    const closesFrom = clock.moment(firstClose, sale.timeZone);
    const listed = await Promise.all(
      lots.slice(0, CLOSING_SOON_LIST_MAX).map(async (lot) => ({
        lotTitle: lot.title,
        lotNumber: lot.lotNumber,
        lotUrl: `${base}${lotPath(lot)}`,
        imageUrl: await this.deps.images.resolve(lot.images?.[0]),
        priceLine: lotPriceLine({
          estimate: lot.marketingDetails?.estimate,
          startingPrice: lot.startingPrice,
        }),
      })),
    );
    const moreCount = lots.length - listed.length;
    return {
      userName: firstName(name),
      saleTitle: sale.title,
      saleUrl: `${base}${salePath(sale)}`,
      partnerSaleUrl: parseWhiteLabelSaleLink(partnerSaleUrl, site.hostname) ?? site.href,
      closingDay: partnerClosingDay(firstClose, now),
      ukTime: partnerClosingTodayUkTime(firstClose),
      ...(closesFrom.local ? { closesFrom } : {}),
      ...(clock.zoneNote ? { zoneNote: clock.zoneNote } : {}),
      lots: listed,
      ...(moreCount > 0 ? { moreCount } : {}),
      signInWithAccount: this.deps.signInWithAccount,
      unsubscribeUrl: links.unsubscribeUrl(userId, ENDING_SOON_TYPE),
      manageUrl: links.manageUrl,
    };
  }
}

/** One entry per person and sale, its lots in catalogue order. */
function groupByPersonAndSale(
  watches: readonly PartnerClosingTodayWatch[],
  sales: ReadonlyMap<string, Sale>,
  lots: ReadonlyMap<string, Lot>,
): PersonSale[] {
  const groups = new Map<string, PersonSale>();
  for (const watch of watches) {
    const sale = sales.get(watch.saleId);
    const lot = lots.get(watch.lotId);
    if (!sale || !lot) continue;
    const key = partnerClosingTodayEmailKey(sale.id, watch.userId);
    const group = groups.get(key) ?? {
      userId: watch.userId,
      sale,
      partnerSaleUrl: watch.partnerSaleUrl,
      lots: [],
    };
    group.lots.push(lot);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.lots.sort((a, b) => (a.lotNumber ?? 0) - (b.lotNumber ?? 0) || a.id.localeCompare(b.id));
  }
  return [...groups.values()];
}
