import { bidCeilingRefusalMessage } from "@auction/domain";
import type {
  BidCeilingChange,
  BidCeilingChangeOutcome,
  BidCeilingView,
  IBidCeilingSettingsStore,
} from "@auction/persistence/interfaces";
import type { BidCeilingDefaultBody, BidCeilingOverrideBody } from "@auction/validators";
import { err, ok } from "neverthrow";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type {
  BidCeilingActor,
  BidCeilingSettingsResult,
  IBidCeilingSettingsService,
} from "../interfaces/bid-ceiling-settings-service.js";

export type BidCeilingSettingsDeps = {
  store: IBidCeilingSettingsStore;
  events: IDomainEventSink;
};

const NOT_FOUND = {
  lot: "We couldn't find that lot.",
  sale: "We couldn't find that sale.",
  platform: "We couldn't find that setting.",
} as const;

/** The three places a bid ceiling is kept, and the one audited way to change each. */
export class BidCeilingSettingsService implements IBidCeilingSettingsService {
  constructor(private readonly deps: BidCeilingSettingsDeps) {}

  async lot(lotId: string): Promise<BidCeilingSettingsResult<BidCeilingView>> {
    const view = await this.deps.store.viewLot(lotId);
    return view ? ok(view) : err({ kind: "not_found", status: 404, message: NOT_FOUND.lot });
  }

  async sale(saleId: string): Promise<BidCeilingSettingsResult<BidCeilingView>> {
    const view = await this.deps.store.viewSale(saleId);
    return view ? ok(view) : err({ kind: "not_found", status: 404, message: NOT_FOUND.sale });
  }

  platform(): Promise<BidCeilingView> {
    return this.deps.store.viewPlatform();
  }

  async changeLot(actor: BidCeilingActor, lotId: string, body: BidCeilingOverrideBody) {
    const outcome = await this.deps.store.changeLot(lotId, {
      proposed: body.ceiling,
      userId: actor.userId,
      record: (tx, change) => this.record(tx, actor, change, body.reason),
    });
    return this.answer(outcome, "lot");
  }

  async changeSale(actor: BidCeilingActor, saleId: string, body: BidCeilingOverrideBody) {
    const outcome = await this.deps.store.changeSale(saleId, {
      proposed: body.ceiling,
      userId: actor.userId,
      record: (tx, change) => this.record(tx, actor, change, body.reason),
    });
    return this.answer(outcome, "sale");
  }

  async changePlatformDefault(actor: BidCeilingActor, body: BidCeilingDefaultBody) {
    const outcome = await this.deps.store.changePlatformDefault({
      proposed: body.ceiling,
      userId: actor.userId,
      record: (tx, change) => this.record(tx, actor, change, body.reason),
    });
    return this.answer(outcome, "platform");
  }

  private answer(
    outcome: BidCeilingChangeOutcome,
    subject: keyof typeof NOT_FOUND,
  ): BidCeilingSettingsResult<BidCeilingView> {
    switch (outcome.outcome) {
      case "not_found":
        return err({ kind: "not_found", status: 404, message: NOT_FOUND[subject] });
      case "refused":
        return err({
          kind: "refused",
          status: 400,
          message: bidCeilingRefusalMessage(outcome.refusal),
          refusal: outcome.refusal,
        });
      default:
        return ok(outcome.view);
    }
  }

  /** One event, written in the transaction of the change, so the audit log never misses one. */
  private async record(
    tx: unknown,
    actor: BidCeilingActor,
    change: BidCeilingChange,
    reason: string,
  ): Promise<void> {
    const sink = this.deps.events.withTx(tx as Parameters<IDomainEventSink["withTx"]>[0]);
    const common = { reason, staffUserId: actor.userId };
    if (change.level === "lot") {
      await sink.publish({
        aggregateType: "lot",
        aggregateId: change.subjectId,
        eventType: "lot.bid_ceiling_changed",
        actorUserId: actor.userId,
        payload: {
          saleId: change.saleId,
          previous: change.previous,
          ceiling: change.value,
          ...common,
        },
      });
    } else if (change.level === "sale") {
      await sink.publish({
        aggregateType: "sale",
        aggregateId: change.subjectId,
        eventType: "sale.bid_ceiling_changed",
        actorUserId: actor.userId,
        payload: { previous: change.previous, ceiling: change.value, ...common },
      });
    } else {
      await sink.publish({
        aggregateType: "bidding_setting",
        aggregateId: change.subjectId,
        eventType: "bidding_setting.changed",
        actorUserId: actor.userId,
        payload: {
          key: change.subjectId,
          previous: change.previous,
          value: change.value,
          ...common,
        },
      });
    }
  }
}
