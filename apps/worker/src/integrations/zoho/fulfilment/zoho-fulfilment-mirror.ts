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
 * Hears the fulfilment events and brings the work each one is about into line in Zoho: the print
 * group for a listing event, the order's prints, framing and dispatch for an order event. Delivery is at least once and in any order, which is safe because each unit works from the state
 * LAX and Zoho are in when it runs.
 */
export class ZohoFulfilmentMirror {
  constructor(
    private readonly deps: {
      groups: Pick<PrintGroupMirror, "deliver">;
      orders: Pick<OrderMirror, "deliver">;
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
      return trigger.kind === "group"
        ? await this.deps.groups.deliver(trigger.artworkId)
        : await this.deps.orders.deliver(trigger.orderId, {
            reportProblems: trigger.reportsProblems,
          });
    } catch (err) {
      const { retryable, error } = crmErrorOutcome(err);
      return retryable ? { outcome: "retry", error } : { outcome: "fatal", error };
    }
  }
}
