import type { SaleStatus } from "@auction/types";

/** The lifecycle actions a sale's menu and the bulk bar both offer. */
export type SaleLifecycleOp = "publish" | "cancel" | "delete";

/** What decides whether a lifecycle action applies to a sale. */
export type SaleLifecycleTarget = {
  status: SaleStatus;
  /** The API says the sale may be deleted (a draft with nothing sold). */
  canDelete: boolean;
  /** Set while ATG owns the sale: it is published, cancelled and deleted there. */
  atgRefusal: string | null;
};

const CANCELLABLE: readonly SaleStatus[] = ["draft", "scheduled", "active"];

const APPLIES: Record<SaleLifecycleOp, (target: SaleLifecycleTarget) => boolean> = {
  publish: (target) => target.status === "draft",
  cancel: (target) => CANCELLABLE.includes(target.status),
  delete: (target) => target.canDelete,
};

const NOT_APPLICABLE: Record<SaleLifecycleOp, string> = {
  publish: "is not a draft",
  cancel: "has ended or is cancelled",
  delete: "cannot be deleted",
};

/** Whether the action is offered for this sale, leaving ATG's ownership aside. */
export function isSaleLifecycleOpOffered(
  op: SaleLifecycleOp,
  target: SaleLifecycleTarget,
): boolean {
  return APPLIES[op](target);
}

/**
 * Why a bulk run skips this sale, as it reads after the sale's name ("Spring sale runs on ATG");
 * null when the run covers it. The menu offers an action to exactly the sales this does not skip,
 * plus a sale ATG owns, which it shows disabled.
 */
export function saleLifecycleSkipReason(
  op: SaleLifecycleOp,
  target: SaleLifecycleTarget,
): string | null {
  if (target.atgRefusal) return "runs on ATG";
  return APPLIES[op](target) ? null : NOT_APPLICABLE[op];
}
