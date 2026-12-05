import {
  ATG_ATTENTION_COPY,
  type AtgAttentionRead,
  atgAttentionHref,
  atgAttentionLabel,
  waitingAtgAttention,
} from "@/lib/admin/sales/atg-attention";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import type { AtgAttentionKind } from "@auction/domain";
import type { AttentionItem } from "@auction/staff-ui";

const SALES_PATH = "/admin/sales";
const ATG_ATTENTION_WORK_KIND = "atg_sale_attention" as const;

const listHref = (kind: AtgAttentionKind) => `${SALES_PATH}?atg_attention=${kind}`;

/** Bidding has finished, or ATG changed the sale: those wait on staff the soonest. */
const URGENT: ReadonlySet<AtgAttentionKind> = new Set(["ready_to_close", "changed_on_atg"]);

/**
 * The Dashboard's lines for sales that run on ATG, only for staff who manage ATG (`read` is null
 * for everyone else). Each links to its sale's ATG tab, or to the list of exactly those sales,
 * and drops out at zero.
 */
export function atgAttentionDashboardQueues(read: AtgAttentionRead | null): AttentionItem[] {
  if (read?.status !== "ok") return [];
  return waitingAtgAttention(read.attention).map(({ kind, count, saleIds }) => ({
    id: `atg-${kind}`,
    label: atgAttentionLabel(kind, count),
    count,
    href: atgAttentionHref(kind, saleIds, listHref),
    tone: "warning" as const,
  }));
}

/** A work inbox row the page builds from the ATG attention counts, not one the API holds. */
export function isAtgAttentionItem(item: Pick<AdminWorkItem, "kind">): boolean {
  return item.kind === ATG_ATTENTION_WORK_KIND;
}

/**
 * The same items as rows of the work inbox, which is where the rest of a person's work waits.
 * They have no actions of their own: the row leads to the ATG tab or the list.
 */
export function atgAttentionWorkItems(read: AtgAttentionRead | null, now: Date): AdminWorkItem[] {
  if (read?.status !== "ok") return [];
  const at = now.toISOString();
  return waitingAtgAttention(read.attention).map(({ kind, count, saleIds }) => ({
    id: `atg-attention-${kind}`,
    kind: ATG_ATTENTION_WORK_KIND,
    domain: "saleroom" as const,
    title: `${count} ${atgAttentionLabel(kind, count)}`,
    subtitle: ATG_ATTENTION_COPY[kind].action,
    href: atgAttentionHref(kind, saleIds, listHref),
    saleId: saleIds.length === 1 ? (saleIds[0] ?? null) : null,
    createdAt: at,
    sourceUpdatedAt: at,
    dueAt: null,
    severity: URGENT.has(kind) ? ("high" as const) : ("medium" as const),
    assignedToUserId: null,
    actions: [],
  }));
}
