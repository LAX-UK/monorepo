import { crmErrorOutcome } from "../../crm/classify-crm-error.js";
import type { CrmSyncResult } from "../../crm/crm-sync-result.js";
import type { CatalogueRecheckHook } from "../catalogue/catalogue-live-apply.js";
import { type FulfilmentEvent, fulfilmentTriggerOf } from "./fulfilment-triggers.js";
import type { OrderMirror } from "./order-mirror.js";
import type { PrintGroupMirror } from "./print-group-mirror.js";

/** The order events after which a basket or reservation a hold waits for may have ended (3.3). */
export const RECHECK_EVENTS: ReadonlySet<string> = new Set([
  "shop.order.paid",
  "shop.edition.released",
]);

/**
 * The listing events after which a run's sale facts can change with no order (PR 3c): a batch of
 * open prints added, and the original sold with the held prints transferred to the collector. A
 * title, price or image edit (`shop.artwork.updated`) changes none of them, so it costs no reads.
 */
export const RUN_FACT_EVENTS: ReadonlySet<string> = new Set(["shop.editions.allocated"]);

/**
 * Hears the fulfilment events and brings the work each one is about into line in Zoho: the print
 * group for a listing event, the order's prints, framing and dispatch for an order event. Delivery is at least once and in any order, which is safe because each unit works from the state
 * LAX and Zoho are in when it runs.
 */
export class ZohoFulfilmentMirror {
  constructor(
    private readonly deps: {
      groups: Pick<PrintGroupMirror, "deliver">;
      /** `deliverRun` keeps a run's sale facts from listing events too (catalogue step, PR 3c). */
      orders: Pick<OrderMirror, "deliver"> & Partial<Pick<OrderMirror, "deliverRun">>;
      /**
       * The catalogue's LAX-side re-check hook (design 3.3, live flip only): a paid order closes
       * its basket and completes its reservations, and a released edition ends one, so holds that
       * wait for either are checked again.
       */
      recheck?: CatalogueRecheckHook;
    },
  ) {}

  async deliver(event: FulfilmentEvent & { id?: number }): Promise<CrmSyncResult> {
    const trigger = fulfilmentTriggerOf(event);
    if (!trigger) return { outcome: "skipped", reason: "event_type_not_handled" };
    if (this.deps.recheck && RECHECK_EVENTS.has(event.eventType)) {
      try {
        await this.deps.recheck.request({ waitsFor: ["basket_closed", "reservation_done"] });
      } catch {
        // The 15-minute safety net re-checks them; the order's own delivery goes on.
      }
    }
    try {
      if (trigger.kind === "group") {
        return await this.deliverGroup(trigger.artworkId, RUN_FACT_EVENTS.has(event.eventType));
      }
      return await this.deps.orders.deliver(trigger.orderId, {
        reportProblems: trigger.reportsProblems,
      });
    } catch (err) {
      const { retryable, error } = crmErrorOutcome(err);
      return retryable ? { outcome: "retry", error } : { outcome: "fatal", error };
    }
  }

  /**
   * A listing event: the print group mirror (in its shadow after the freeze), then the run's sale
   * facts, which a batch of open prints or the original's sale change with no order (PR 3c). The
   * group's own result stands unless it skipped and the run's facts were written.
   */
  private async deliverGroup(artworkId: string, runFacts: boolean): Promise<CrmSyncResult> {
    const group = await this.deps.groups.deliver(artworkId);
    const wrote =
      runFacts && this.deps.orders.deliverRun ? await this.deps.orders.deliverRun(artworkId) : 0;
    if (wrote > 0 && group.outcome === "skipped") {
      return { outcome: "success", providerReference: `Run:${artworkId}` };
    }
    return group;
  }
}
