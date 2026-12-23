import type { AdminRestrictedMaterialClearanceResult } from "@auction/shop-contracts";
import type {
  RestrictedMaterialClearanceRefusal,
  RestrictedMaterialRegister,
} from "../ports/restricted-material.ports.js";
import type { SoldAttentionAudit } from "../ports/sold-attention.ports.js";

export type RestrictedMaterialClearanceOutcome =
  | { kind: "cleared"; result: AdminRestrictedMaterialClearanceResult }
  | { kind: "not_found" }
  | { kind: "refused"; message: string };

const REFUSAL_MESSAGE: Record<Exclude<RestrictedMaterialClearanceRefusal, "not_found">, string> = {
  not_a_bid_item: "Only watches, jewellery and objects carry restricted material.",
  nothing_to_clear: "Zoho shows no restricted material on this item, so there is nothing to clear.",
  value_changed:
    "Zoho now shows a different restricted material. Check the item again before clearing it.",
  already_cleared: "This restricted material is already cleared for this item.",
};

/**
 * An Administrator clears a Bid item's restricted material so it may be offered at auction
 * (zoho-catalogue-master 9.7, PR 5). The decision is LAX's, the fact is Zoho's: the clearance is for
 * the value staff saw, is refused when Zoho's value has changed since, and lapses (the item is held
 * again) as soon as Zoho's value changes. The Zoho hold closes on the catalogue sync's next re-check
 * of holds waiting for a clearance (at most 15 minutes).
 */
/** The register and the staff audit, bound to one transaction. */
export type RestrictedMaterialClearanceScope = {
  register: RestrictedMaterialRegister;
  audit?: SoldAttentionAudit;
};

export class RestrictedMaterialClearanceService {
  constructor(
    private readonly deps: RestrictedMaterialClearanceScope & {
      /**
       * Runs the clearance and its staff audit in one transaction, so a clearance never stands
       * without its audit row (PR 5 review nit 16). Unset (unit tests): the deps above are used.
       */
      transaction?: <T>(
        work: (scope: RestrictedMaterialClearanceScope) => Promise<T>,
      ) => Promise<T>;
      now?: () => Date;
    },
  ) {}

  clear(input: {
    registerId: string;
    material: string;
    reason: string;
    actorSubjectId: string;
  }): Promise<RestrictedMaterialClearanceOutcome> {
    const { transaction } = this.deps;
    return transaction
      ? transaction((scope) => this.clearIn(scope, input))
      : this.clearIn(this.deps, input);
  }

  private async clearIn(
    scope: RestrictedMaterialClearanceScope,
    input: { registerId: string; material: string; reason: string; actorSubjectId: string },
  ): Promise<RestrictedMaterialClearanceOutcome> {
    const reason = input.reason.trim();
    const result = await scope.register.clearRestrictedMaterial({
      registerId: input.registerId,
      expected: input.material,
      reason,
      actor: `staff:${input.actorSubjectId}`,
      now: (this.deps.now ?? (() => new Date()))(),
    });
    if (!result.ok) {
      return result.reason === "not_found"
        ? { kind: "not_found" }
        : { kind: "refused", message: REFUSAL_MESSAGE[result.reason] };
    }
    await scope.audit?.({
      actorSubjectId: input.actorSubjectId,
      capability: "artwork_register.clear_restricted_material",
      action: "clear_restricted_material",
      targetType: "artwork_register",
      targetId: result.entry.id,
      beforeJson: { restrictedMaterialCleared: null },
      afterJson: { restrictedMaterialCleared: input.material, reason },
    });
    return {
      kind: "cleared",
      result: {
        registerId: result.entry.id,
        restrictedMaterial: result.entry.bidItem?.restrictedMaterial ?? input.material,
        cleared: input.material,
      },
    };
  }
}
