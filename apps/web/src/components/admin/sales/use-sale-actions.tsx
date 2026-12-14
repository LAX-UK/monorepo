"use client";

import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { adminSoftDeleteSaleResultAction } from "@/lib/actions/admin-sales";
import {
  adminCancelSaleResultAction,
  adminMarkSaleEndedResultAction,
  adminPublishSaleResultAction,
  adminSaleAnnouncePreviewAction,
  adminUnpublishSaleResultAction,
} from "@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations";
import { humanizeSetupError } from "@/lib/admin/sale-setup/humanize-setup-error";
import { isSaleLifecycleOpOffered } from "@/lib/admin/sales/sale-lifecycle-eligibility";
import type { OverflowAction } from "@auction/staff-ui";
import { formatStaffNumber } from "@auction/staff-ui";
import { ATG_ADMIN_ACCESS, type SaleStatus } from "@auction/types";
import { saleDeleteConfirmationPhrase } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

/** What the sale actions need to know about a sale, from a list row or the sale page. */
export type SaleActionTarget = {
  id: string;
  title: string;
  status: SaleStatus;
  /** Run in a saleroom (onsite or hybrid), so staff end it by hand. */
  saleroom: boolean;
  /** The API says the sale may be deleted (a draft with nothing sold). */
  canDelete: boolean;
  /**
   * Set while ATG owns the sale: why it is published, cancelled and deleted there, not here. The
   * sentence is the one the API returns for the sale's state.
   */
  atgRefusal: string | null;
  /** Why publishing is blocked (setup not finished), when it is. */
  publishBlockedReason?: string | null;
  /**
   * Lots that have not been offered yet (see `countLotsNotOffered`), when the surface already
   * knows them. The End sale box says what becomes of them; a list row does not know, so it
   * leaves the line out.
   */
  lotsNotOffered?: number;
  /**
   * The lot on the block now, when the room has one: `number` is its lot number (null when it has
   * none). The End sale box says it closes unsold too. Absent when no lot is on the block.
   */
  lotOnBlock?: { number: string | number | null } | null;
};

/**
 * Lots the room has not offered yet: scheduled, or open for bids (mid-room the lots still to come
 * are open, not scheduled) but not the one on the block now.
 */
export function countLotsNotOffered(
  lots: readonly { id: string; status: string }[],
  onBlockLotId: string | null,
): number {
  return lots.filter(
    (lot) => (lot.status === "scheduled" || lot.status === "active") && lot.id !== onBlockLotId,
  ).length;
}

/**
 * The End sale box's line about those lots; empty when there are none. Only the clerk's hammer
 * sells a lot in the room, so every lot not offered by then closes unsold, whatever bids it holds.
 */
export function lotsNotOfferedNote(count: number | undefined): string {
  if (!count || count < 1) return "";
  return count === 1
    ? "1 lot has not been offered yet. It will close unsold. "
    : `${formatStaffNumber(count)} lots have not been offered yet. They will close unsold. `;
}

/** The End sale box's line about the lot on the block; empty when there is none. */
export function lotOnBlockNote(lotOnBlock: SaleActionTarget["lotOnBlock"]): string {
  if (!lotOnBlock) return "";
  const who = lotOnBlock.number == null ? "The lot" : `Lot ${lotOnBlock.number}`;
  return `${who} is on the block and will also close unsold. `;
}

/** Codes the API gives when a sale's lots changed under a publish, or a lot opened before an unpublish. */
const SALE_LOTS_CHANGED_CODE = "sale_lots_changed";
const LOT_ALREADY_OPENED_CODE = "lot_already_opened";

/**
 * A sale's state-changing actions, the same from a list row's `…` menu and the sale page:
 * publish, revert to draft, end an onsite sale, cancel and delete. Each asks first through the
 * kit confirm; ending and cancelling take a reason (and a fresh sign-in when the API asks), and
 * deleting needs the sale's delete phrase typed. Actions the role can never take are left out.
 */
export function useSaleActions(
  { canManageSales }: { canManageSales: boolean },
  options: { afterDelete?: () => void; onConnectRequired?: (message: string) => void } = {},
) {
  const confirm = useStaffConfirm();
  const router = useRouter();
  const { ask } = confirm;
  const { afterDelete, onConnectRequired } = options;

  const publish = useCallback(
    async (sale: SaleActionTarget) => {
      // The count is a courtesy: if it cannot be read the box still works, without a number.
      const preview = await adminSaleAnnouncePreviewAction(sale.id).catch(() => null);
      const subscribers = preview?.ok ? (preview.data?.subscribers ?? null) : null;
      ask({
        title: `Publish ${sale.title}?`,
        description:
          "The sale and its lots are scheduled and appear to bidders on the site. Registrations open as set in the sale.",
        confirmLabel: "Publish sale",
        option: {
          label: "Announce to sale alert subscribers",
          description:
            subscribers === null
              ? "They get it in the next 08:00 email. Clients also see it in the app now."
              : `${formatStaffNumber(subscribers)} ${subscribers === 1 ? "person" : "people"}, in the next 08:00 email. Clients also see it in the app now.`,
          defaultChecked: true,
        },
        run: async ({ option }) => {
          const result = await adminPublishSaleResultAction(sale.id, { announce: option });
          return result.ok
            ? result
            : {
                ...result,
                error: humanizeSetupError({ message: result.error, errorCode: result.errorCode }),
              };
        },
        success: `${sale.title} published`,
        onFailure: (failure) => {
          // The lots changed under the publish: show the current list behind the message.
          if (failure.errorCode === SALE_LOTS_CHANGED_CODE) router.refresh();
          if (failure.errorCode !== "connect_required" || !onConnectRequired) return false;
          onConnectRequired(failure.error);
          return true;
        },
      });
    },
    [ask, onConnectRequired, router],
  );

  const unpublish = useCallback(
    (sale: SaleActionTarget) =>
      ask({
        title: `Revert ${sale.title} to draft?`,
        description:
          "The sale comes off the site and every scheduled lot in it goes back to draft. You can publish it again later.",
        confirmLabel: "Revert to draft",
        run: () => adminUnpublishSaleResultAction(sale.id),
        success: `${sale.title} is a draft again`,
        onFailure: (failure) => {
          // A lot opened first: the sale page behind the message must show it as live.
          if (failure.errorCode === LOT_ALREADY_OPENED_CODE) router.refresh();
          return false;
        },
      }),
    [ask, router],
  );

  const markEnded = useCallback(
    (sale: SaleActionTarget) =>
      ask({
        title: `End ${sale.title}?`,
        description: `${lotsNotOfferedNote(sale.lotsNotOffered)}${lotOnBlockNote(sale.lotOnBlock)}The saleroom closes and every lot still open ends now. Results go to buyers and sellers. This cannot be undone.`,
        confirmLabel: "End sale",
        tone: "danger",
        reason: {
          label: "Reason for ending",
          description: "Kept in the audit log.",
          maxLength: 500,
        },
        stepUpAction: "end this sale",
        run: ({ reason }) => adminMarkSaleEndedResultAction(sale.id, reason),
        success: `${sale.title} ended`,
      }),
    [ask],
  );

  const cancel = useCallback(
    (sale: SaleActionTarget) =>
      ask({
        title: `Cancel ${sale.title}?`,
        description:
          sale.status === "active"
            ? "Bidding stops now on every lot, and the sale comes off the site. Approved bidders may need a follow-up. This cannot be undone."
            : "The sale will not go ahead and its lots are cancelled with it. It stays in the lists as cancelled. This cannot be undone.",
        confirmLabel: "Cancel sale",
        cancelLabel: "Keep sale",
        tone: "danger",
        reason: {
          label: "Reason for cancelling",
          description: "Kept with the sale and in the audit log.",
          maxLength: 500,
        },
        stepUpAction: "cancel this sale",
        run: ({ reason }) => adminCancelSaleResultAction(sale.id, reason),
        success: `${sale.title} cancelled`,
      }),
    [ask],
  );

  const remove = useCallback(
    (sale: SaleActionTarget) => {
      const phrase = saleDeleteConfirmationPhrase(sale.title);
      ask({
        title: `Delete ${sale.title}?`,
        description:
          "The sale and its lots are removed from the catalogue; their records are kept for audit. To keep it visible as cancelled, cancel it instead.",
        confirmLabel: "Delete sale",
        tone: "danger",
        typedConfirmation: phrase,
        run: () => adminSoftDeleteSaleResultAction(sale.id, phrase),
        success: `${sale.title} deleted`,
        ...(afterDelete ? { onSuccess: afterDelete } : {}),
      });
    },
    [ask, afterDelete],
  );

  const actionsFor = useCallback(
    (sale: SaleActionTarget): OverflowAction[] => {
      if (!canManageSales) return [];
      const actions: OverflowAction[] = [];
      // A sale ATG owns keeps its three lifecycle actions disabled under one note, shown to the
      // staff who manage ATG; nobody else is offered them.
      const onAtg = sale.atgRefusal
        ? { disabledNote: sale.atgRefusal, requires: ATG_ADMIN_ACCESS }
        : null;
      if (isSaleLifecycleOpOffered("publish", sale)) {
        const blocked = sale.publishBlockedReason ?? null;
        actions.push({
          id: "publish",
          label: "Publish sale",
          onSelect: () => publish(sale),
          ...(onAtg ?? (blocked ? { disabledReason: blocked } : {})),
        });
      }
      if (sale.status === "scheduled") {
        actions.push({
          id: "unpublish",
          label: "Revert to draft",
          onSelect: () => unpublish(sale),
        });
      }
      if (sale.saleroom && (sale.status === "active" || sale.status === "scheduled")) {
        actions.push({
          id: "end",
          label: "End onsite sale…",
          tone: "danger",
          onSelect: () => markEnded(sale),
        });
      }
      if (isSaleLifecycleOpOffered("cancel", sale)) {
        actions.push({
          id: "cancel",
          label: "Cancel sale…",
          tone: "danger",
          onSelect: () => cancel(sale),
          ...(onAtg ?? {}),
        });
      }
      if (isSaleLifecycleOpOffered("delete", sale) || onAtg) {
        actions.push({
          id: "delete",
          label: "Delete sale…",
          tone: "danger",
          onSelect: () => remove(sale),
          ...(onAtg ?? {}),
        });
      }
      return actions;
    },
    [canManageSales, publish, unpublish, markEnded, cancel, remove],
  );

  return { actionsFor, publish, cancel, remove, dialogs: confirm.dialog };
}
