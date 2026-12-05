"use client";

import { returnToInventoryRequest } from "@/components/admin/lots/return-to-inventory-request";
import { useBuyerDefaultDialog } from "@/components/admin/lots/use-buyer-default-dialog";
import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import {
  adminApproveWithdrawalRequestResultAction,
  adminCancelLotResultAction,
  adminDeclineWithdrawalRequestResultAction,
  adminPublishLotResultAction,
  adminReturnLotToLaxArtResultAction,
  adminSoftDeleteLotResultAction,
} from "@/lib/actions/admin";
import {
  type LaxArtReturnOutcome,
  laxArtReturnSuccessHint,
  laxArtReturnSuccessMessage,
} from "@/lib/admin/lots/lax-art-return";
import { humanizeSetupError } from "@/lib/admin/sale-setup/humanize-setup-error";
import type { OverflowAction } from "@auction/staff-ui";
import type { LotStatus } from "@auction/types";
import { lotDeleteConfirmationPhrase } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";

/** What the lot actions need to know about a lot, from a list row or the lot page. */
export type LotActionTarget = {
  id: string;
  title: string;
  status: LotStatus;
  /** The lot's sale is still a draft: its lots are published with the sale. */
  inDraftSale: boolean;
  /** The API says this lot may be deleted (no bids, not live). */
  canDelete: boolean;
  /** Ended with a winner: it can no longer go back to inventory. */
  hasWinner: boolean;
  /** ATG sold it: there is no LAX buyer to default, so the action points to the settlement runbook. */
  soldOnAtg?: boolean;
  /** The lot sells on ATG: ATG runs its bidding, so it is neither published nor withdrawn here. */
  onAtg?: boolean;
  /** The seller asked to withdraw it, and the request is waiting for a decision. */
  withdrawalRequested: boolean;
  /** Why publishing is blocked (e.g. no photos), when it is. */
  publishBlockedReason?: string | null;
  /**
   * The artwork register record behind the lot, with whether it can go back to lax.art. Left out
   * for a lot with no record, and wherever the lot page's check is not at hand (list rows).
   */
  laxArtReturn?: { title: string; stockCode: string; canReturn: boolean; reasons: string[] } | null;
};

export type LotActionAccess = {
  canManageCatalog: boolean;
  canManageAuction: boolean;
  canDecideWithdrawals: boolean;
};

const WITHDRAWABLE: readonly LotStatus[] = ["draft", "scheduled", "active"];
const RETURNABLE: readonly LotStatus[] = ["ended", "cancelled", "voided"];

/**
 * A lot's state-changing actions, the same from a list row's `…` menu, the record panel and the
 * lot page: publish, decide a seller's withdrawal request, withdraw the lot, return it to
 * inventory and delete it. Each asks first through the kit confirm; withdrawing, returning and
 * declining take a reason, and deleting needs the lot's delete phrase typed. Actions a role can
 * never take are left out; ones the lot's state blocks are disabled with the reason.
 */
export function useLotActions(
  access: LotActionAccess,
  options: { afterDelete?: () => void; onConnectRequired?: (message: string) => void } = {},
) {
  const router = useRouter();
  const confirm = useStaffConfirm();
  const buyerDefault = useBuyerDefaultDialog();
  const { ask } = confirm;
  const { afterDelete, onConnectRequired } = options;

  const publish = useCallback(
    (lot: LotActionTarget) => {
      const idempotencyKey = `lot-publish-${crypto.randomUUID()}`;
      ask({
        title: `Publish ${lot.title}?`,
        description:
          "The lot is scheduled and appears on the site when its sale timing says so. Publish only once the catalogue details are complete.",
        confirmLabel: "Publish lot",
        run: async () => {
          const result = await adminPublishLotResultAction(lot.id, idempotencyKey);
          return result.ok
            ? result
            : {
                ...result,
                error: humanizeSetupError({ message: result.error, errorCode: result.errorCode }),
              };
        },
        success: `${lot.title} published`,
        onFailure: (failure) => {
          if (failure.errorCode !== "connect_required" || !onConnectRequired) return false;
          onConnectRequired(failure.error);
          return true;
        },
      });
    },
    [ask, onConnectRequired],
  );

  const withdraw = useCallback(
    (lot: LotActionTarget) =>
      ask({
        title: `Withdraw ${lot.title}?`,
        description:
          lot.status === "active"
            ? "Bidding stops now and the lot comes off the site. Bidders who bid are told it was withdrawn. This cannot be undone."
            : "The lot will not go on sale. It stays in the lists as withdrawn. This cannot be undone.",
        confirmLabel: "Withdraw lot",
        tone: "danger",
        reason: {
          label: "Reason for withdrawing",
          description: "Kept in the audit log with your name.",
          maxLength: 500,
        },
        stepUpAction: "withdraw this lot",
        run: ({ reason }) => adminCancelLotResultAction(lot.id, { reason }),
        success: `${lot.title} withdrawn`,
      }),
    [ask],
  );

  const approveWithdrawal = useCallback(
    (lot: LotActionTarget) =>
      ask({
        title: `Approve the seller's request to withdraw ${lot.title}?`,
        description:
          "The lot is withdrawn from its sale and the seller is told. This cannot be undone.",
        confirmLabel: "Approve and withdraw",
        tone: "danger",
        stepUpAction: "approve this withdrawal",
        run: () => adminApproveWithdrawalRequestResultAction(lot.id),
        success: `Withdrawal approved. ${lot.title} is withdrawn.`,
      }),
    [ask],
  );

  const declineWithdrawal = useCallback(
    (lot: LotActionTarget) =>
      ask({
        title: `Decline the request to withdraw ${lot.title}?`,
        description: "The lot stays in its sale. The seller is emailed your reason.",
        confirmLabel: "Decline and tell the seller",
        reason: {
          label: "Reason for the seller",
          description: "Sent to the seller as written.",
          maxLength: 1000,
        },
        stepUpAction: "decline this withdrawal",
        run: ({ reason }) => adminDeclineWithdrawalRequestResultAction(lot.id, reason),
        success: "Withdrawal declined. The seller has been told.",
      }),
    [ask],
  );

  const returnToInventory = useCallback(
    (lot: LotActionTarget) => ask(returnToInventoryRequest(lot)),
    [ask],
  );

  // The API's answer to the last return, read by the toast once the action has run.
  const laxArtOutcome = useRef<LaxArtReturnOutcome | null>(null);

  const returnToLaxArt = useCallback(
    (lot: LotActionTarget) => {
      laxArtOutcome.current = null;
      ask({
        title: `Return ${lot.title} to lax.art?`,
        description:
          "If the artwork has a lax.art listing, it is reopened as a draft, and nothing goes live until you publish it in LAX Admin. If it was never listed there, only the LAX register is updated and no draft is made. This lot stays here as it is.",
        confirmLabel: "Return to lax.art",
        run: async () => {
          const result = await adminReturnLotToLaxArtResultAction(lot.id);
          if (!result.ok) return result;
          laxArtOutcome.current = result.data ?? null;
          return { ok: true };
        },
        success: () => laxArtReturnSuccessMessage(lot.title, laxArtOutcome.current),
        successDescription: () => laxArtReturnSuccessHint(laxArtOutcome.current),
      });
    },
    [ask],
  );

  const remove = useCallback(
    (lot: LotActionTarget) => {
      const phrase = lotDeleteConfirmationPhrase(lot.title);
      ask({
        title: `Delete ${lot.title}?`,
        description:
          "The lot is removed from the catalogue; its record is kept for audit. To keep it visible as withdrawn, withdraw it instead.",
        confirmLabel: "Delete lot",
        tone: "danger",
        typedConfirmation: phrase,
        run: () => adminSoftDeleteLotResultAction(lot.id, phrase),
        success: `${lot.title} deleted`,
        ...(afterDelete ? { onSuccess: afterDelete } : {}),
      });
    },
    [ask, afterDelete],
  );

  const actionsFor = useCallback(
    (lot: LotActionTarget): OverflowAction[] => {
      const actions: OverflowAction[] = [];
      if (access.canManageCatalog && lot.status === "draft" && !lot.onAtg) {
        const blocked = lot.inDraftSale
          ? "Lots in a draft sale are published with the sale"
          : (lot.publishBlockedReason ?? null);
        actions.push({
          id: "publish",
          label: "Publish lot",
          onSelect: () => publish(lot),
          ...(blocked ? { disabledReason: blocked } : {}),
        });
      }
      if (access.canDecideWithdrawals && lot.withdrawalRequested) {
        actions.push(
          {
            id: "approve-withdrawal",
            label: "Approve withdrawal request",
            onSelect: () => approveWithdrawal(lot),
          },
          {
            id: "decline-withdrawal",
            label: "Decline withdrawal request",
            onSelect: () => declineWithdrawal(lot),
          },
        );
      }
      if (access.canManageAuction && WITHDRAWABLE.includes(lot.status) && !lot.onAtg) {
        actions.push({
          id: "withdraw",
          label: "Withdraw lot…",
          tone: "danger",
          onSelect: () => withdraw(lot),
        });
      }
      if (access.canManageAuction && RETURNABLE.includes(lot.status)) {
        actions.push({
          id: "return",
          label: "Return to inventory…",
          tone: "danger",
          onSelect: () => returnToInventory(lot),
          ...(lot.hasWinner
            ? {
                disabledReason:
                  "A sold lot stays with its buyer. If they have not paid, use Buyer default.",
              }
            : {}),
        });
      }
      if (access.canManageAuction && lot.laxArtReturn) {
        const { canReturn, reasons } = lot.laxArtReturn;
        actions.push({
          id: "return-to-lax-art",
          label: "Return to lax.art…",
          onSelect: () => returnToLaxArt(lot),
          ...(canReturn ? {} : { disabledReason: reasons[0] ?? "This lot cannot go back yet" }),
        });
      }
      if (access.canManageAuction && lot.status === "ended" && lot.soldOnAtg) {
        actions.push({
          id: "buyer-default",
          label: "Buyer default…",
          tone: "danger",
          onSelect: () => undefined,
          disabledReason: "Sold on ATG: follow the ATG settlement runbook",
        });
      } else if (access.canManageAuction && lot.status === "ended" && lot.hasWinner) {
        actions.push({
          id: "buyer-default",
          label: "Buyer default…",
          tone: "danger",
          onSelect: () => buyerDefault.open({ id: lot.id, title: lot.title }),
        });
      }
      if (access.canManageAuction && lot.canDelete) {
        actions.push({
          id: "delete",
          label: "Delete lot…",
          tone: "danger",
          onSelect: () => remove(lot),
        });
      }
      return actions;
    },
    [
      access,
      publish,
      approveWithdrawal,
      declineWithdrawal,
      withdraw,
      returnToInventory,
      returnToLaxArt,
      buyerDefault,
      remove,
    ],
  );

  return {
    actionsFor,
    publish,
    withdraw,
    remove,
    dialogs: (
      <>
        {confirm.dialog}
        {buyerDefault.dialog}
      </>
    ),
    refresh: () => router.refresh(),
  };
}
