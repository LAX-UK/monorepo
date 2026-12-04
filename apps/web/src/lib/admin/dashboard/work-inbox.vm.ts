import type { AttentionDomain } from "@/lib/admin/admin-home-types";
import { MANUAL_REVIEW_RELEASE } from "@/lib/admin/finance/manual-review-copy";
import type {
  AdminWorkItem,
  AdminWorkItemAction,
  AdminWorkItemDomain,
  AdminWorkItemSeverity,
} from "@/lib/data/http/admin-work-items.schema";
import type { StatusPresentation } from "@auction/staff-ui";

export type WorkAssignment = "mine" | "unassigned" | "all";
export type WorkArea = AdminWorkItemDomain | "all";

export const WORK_AREA_LABELS: Record<AdminWorkItemDomain, string> = {
  finance: "Finance",
  compliance: "Compliance",
  catalogue: "Catalogue",
  saleroom: "Saleroom",
  fulfilment: "Fulfilment",
  clients: "Clients",
};

const WORK_AREAS = Object.keys(WORK_AREA_LABELS) as AdminWorkItemDomain[];

/** The work areas each dashboard profile's queue groups cover. */
const AREAS_BY_QUEUE: Record<AttentionDomain, AdminWorkItemDomain[]> = {
  Finance: ["finance"],
  Compliance: ["compliance"],
  Catalog: ["catalogue"],
  Operations: ["saleroom", "fulfilment"],
  People: ["clients"],
};

/** Each action as a menu item and a button: the verb, and the object where it helps. */
export const WORK_ACTION_LABELS: Record<AdminWorkItemAction, string> = {
  start_review: "Start review",
  reject: "Reject",
  assign_to_me: "Assign to me",
  mark_in_progress: "Claim",
  decline: "Decline",
  capture: MANUAL_REVIEW_RELEASE.confirmLabel,
  refund: "Refund payment",
  reinstate_payment: "Reinstate payment",
  mark_handled: "Mark handled",
  approve_registration: "Approve registration",
  reject_registration: "Reject registration",
  confirm_telephone: "Confirm booking",
  assign_clerk: "Assign me as clerk",
  release_fulfilment: "Release for fulfilment",
  ready_for_collection: "Mark ready for collection",
  delivered: "Mark delivered",
};

/** What to do about an item that has no button of its own: one sentence per kind that needs one. */
const WORK_KIND_GUIDANCE: Partial<Record<AdminWorkItem["kind"], string>> = {
  payment_overdue: "Remind the buyer, or record a buyer default from the lot.",
  reoffer_no_reply:
    "Record the seller's answer if they have given one, or return the lot to inventory.",
  reoffer_ready: "Send the offer to the next bidder from the lot.",
  reoffer_decision: "Offer the lot to the next bidder, or return it to inventory.",
  reoffer_accepted: "Nothing to do. The new buyer has been invoiced.",
  seller_payout_held:
    "Fix what the item names from the lot. The sale joins the next payout once it is fixed.",
};

const DEFAULT_GUIDANCE = "Open the record to deal with it";

/** The "What to do" line: the item's actions, else what its kind needs, else a pointer to the record. */
export function workItemGuidance(item: Pick<AdminWorkItem, "kind" | "actions">): string {
  if (item.actions.length > 0) {
    return item.actions.map((action) => WORK_ACTION_LABELS[action]).join(", ");
  }
  return WORK_KIND_GUIDANCE[item.kind] ?? DEFAULT_GUIDANCE;
}

/** Past tense for the toast once an action is done: "Payment captured". */
const WORK_ACTION_DONE: Record<AdminWorkItemAction, string> = {
  start_review: "Review started",
  reject: "Rejected",
  assign_to_me: "Assigned to you",
  mark_in_progress: "Claimed",
  decline: "Declined",
  capture: "Released for checkout",
  refund: "Refund started",
  reinstate_payment: "Payment reinstated",
  mark_handled: "Marked handled",
  approve_registration: "Registration approved",
  reject_registration: "Registration rejected",
  confirm_telephone: "Booking confirmed",
  assign_clerk: "Assigned you as clerk",
  release_fulfilment: "Released for fulfilment",
  ready_for_collection: "Marked ready for collection",
  delivered: "Marked delivered",
};

/**
 * Actions that ask first with a plain confirm: they move money or cannot be taken back.
 * Decisions that tell a customer (reject, decline) ask for a written reason instead, in the
 * dialogs the full screens share.
 */
const CONFIRMED_ACTIONS = new Set<AdminWorkItemAction>([
  "capture",
  "refund",
  "reinstate_payment",
  "release_fulfilment",
  "delivered",
]);

const DESTRUCTIVE_ACTIONS = new Set<AdminWorkItemAction>([
  "reject",
  "refund",
  "reject_registration",
]);

/** Kinds whose work can be assigned to a person. */
const ASSIGNABLE_KINDS = new Set<string>([
  "submission_review",
  "aml_screening",
  "sof_case",
  "legal_entity_kyb",
  "lot_withdrawal",
]);

export function workActionDone(item: AdminWorkItem, action: AdminWorkItemAction): string {
  return `${WORK_ACTION_DONE[action]}: ${item.title}`;
}

/**
 * What an item is about, without its kind prefix: "Lot 12: Blue interior" from "Condition report
 * — Lot 12: Blue interior". Titles with no prefix are returned as they are.
 */
export function workItemSubject(item: Pick<AdminWorkItem, "title">): string {
  const at = item.title.indexOf(" — ");
  return at >= 0 ? item.title.slice(at + 3) : item.title;
}

export function workActionIsDestructive(action: AdminWorkItemAction): boolean {
  return DESTRUCTIVE_ACTIONS.has(action);
}

/** What the confirm says before an action that moves money or cannot be taken back. */
export function workActionConfirm(
  item: AdminWorkItem,
  action: AdminWorkItemAction,
): { title: string; description: string; confirmLabel: string } | null {
  if (!CONFIRMED_ACTIONS.has(action) || action === "refund") return null;
  const label = WORK_ACTION_LABELS[action];
  const asks: Partial<Record<AdminWorkItemAction, { title: string; description: string }>> = {
    capture: {
      title: `Release ${workItemSubject(item)} for checkout?`,
      description: MANUAL_REVIEW_RELEASE.description,
    },
    reinstate_payment: {
      title: `Reinstate the payment for ${item.title}?`,
      description:
        "The buyer's payment is recorded as paid and the lot moves on, as if the checkout had finished.",
    },
    release_fulfilment: {
      title: `Release ${item.title} for fulfilment?`,
      description: "The lot moves on to packing and dispatch.",
    },
    delivered: {
      title: `Mark ${item.title} delivered?`,
      description: "The buyer is told their lot has arrived.",
    },
  };
  const ask = asks[action];
  return ask ? { ...ask, confirmLabel: label } : null;
}

/**
 * The facts a held-payment confirm shows: the buyer and the amount, from a subtitle that reads
 * "buyer · £1,000.00". A subtitle in any other shape is shown whole, as "Payment".
 */
export function heldPaymentFacts(
  subtitle: string,
): { label: string; value: string; numeric?: boolean }[] {
  const at = subtitle.lastIndexOf(" · ");
  if (at < 0) return [{ label: "Payment", value: subtitle }];
  return [
    { label: "Buyer", value: subtitle.slice(0, at) },
    { label: "Amount", value: subtitle.slice(at + 3), numeric: true },
  ];
}

/** Urgent and high work is marked; everything else carries no badge, so the marks stand out. */
export function workPriority(severity: AdminWorkItemSeverity): StatusPresentation | null {
  if (severity === "critical") return { label: "Urgent", tone: "danger" };
  if (severity === "high") return { label: "High", tone: "warning" };
  return null;
}

export function workItemIsAssignable(item: AdminWorkItem): boolean {
  return ASSIGNABLE_KINDS.has(item.kind);
}

/** Who has the work: "You", "Someone else" or "No one yet"; null when it is never assigned. */
export function workOwner(item: AdminWorkItem, actorUserId: string): string | null {
  if (!workItemIsAssignable(item)) return null;
  if (item.assignedToUserId === actorUserId) return "You";
  if (item.assignedToUserId) return "Someone else";
  return "No one yet";
}

/** The work areas this person's dashboard shows, in a fixed order. */
export function workAreasFor(queues: readonly AttentionDomain[]): AdminWorkItemDomain[] {
  const allowed = new Set(queues.flatMap((queue) => AREAS_BY_QUEUE[queue] ?? []));
  return WORK_AREAS.filter((area) => allowed.has(area));
}

export function parseWorkArea(raw: string | undefined): WorkArea {
  return raw && (WORK_AREAS as string[]).includes(raw) ? (raw as AdminWorkItemDomain) : "all";
}

export function parseWorkAssignment(raw: string | undefined): WorkAssignment {
  return raw === "mine" || raw === "unassigned" ? raw : "all";
}

export function filterWorkByArea(items: readonly AdminWorkItem[], area: WorkArea): AdminWorkItem[] {
  return area === "all" ? [...items] : items.filter((item) => item.domain === area);
}

/** The Overview URL for an area and assignment, keeping the metrics period. */
export function workInboxHref(
  base: { area: WorkArea; assignment: WorkAssignment; period?: string | undefined },
  change: Partial<{ area: WorkArea; assignment: WorkAssignment; item: string | null }> = {},
): string {
  const area = change.area ?? base.area;
  const assignment = change.assignment ?? base.assignment;
  const params = new URLSearchParams();
  if (area !== "all") params.set("area", area);
  if (assignment !== "all") params.set("assignment", assignment);
  if (base.period) params.set("period", base.period);
  if (change.item) params.set("item", change.item);
  const query = params.toString();
  return query ? `/admin?${query}` : "/admin";
}

/** One tab per area this person works in, each with its count, after "All". */
export function workAreaViews(input: {
  areas: readonly AdminWorkItemDomain[];
  counts: Partial<Record<AdminWorkItemDomain, number>>;
  total: number;
  href: (area: WorkArea) => string;
}) {
  return [
    { id: "all", label: "All", count: input.total, href: input.href("all") },
    ...input.areas.map((area) => ({
      id: area,
      label: WORK_AREA_LABELS[area],
      count: input.counts[area] ?? 0,
      href: input.href(area),
    })),
  ];
}

/**
 * The one action every chosen item offers, for the bulk bar. Refunds are never bulk: each needs
 * its own reason and confirm.
 */
export function sharedWorkAction(items: readonly AdminWorkItem[]): AdminWorkItemAction | null {
  const [first, ...rest] = items;
  if (!first) return null;
  return (
    first.actions.find(
      (action) => action !== "refund" && rest.every((item) => item.actions.includes(action)),
    ) ?? null
  );
}

/** The record behind a work item: "payment:pay_1" is payment pay_1. */
export function workItemEntityId(item: AdminWorkItem): string {
  const at = item.id.indexOf(":");
  return at >= 0 ? item.id.slice(at + 1) : item.id;
}

/** "3 items · 1 urgent", or "Nothing waiting". */
export function workInboxSummary(items: readonly AdminWorkItem[]): string {
  if (items.length === 0) return "Nothing waiting";
  const urgent = items.filter((item) => item.severity === "critical").length;
  const count = `${items.length} ${items.length === 1 ? "item" : "items"}`;
  return urgent > 0 ? `${count} · ${urgent} urgent` : count;
}
