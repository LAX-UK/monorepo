"use client";

import {
  ChangePaddleDialog,
  type PaddleChangeTarget,
} from "@/components/admin/change-paddle-dialog";
import {
  BidLimitDialog,
  type BidLimitTarget,
} from "@/components/admin/sale-detail/tabs/bid-limit-dialog";
import { rejectRegistrationRequest } from "@/components/admin/sale-detail/tabs/reject-registration-request";
import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { adminDecideSaleRegistrationResultAction } from "@/lib/actions/admin";
import { checkInBidder } from "@/lib/admin/saleroom/check-in.client";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { decimalToMinorUnits } from "@/lib/data/view-models/client-commerce-tab.vm";
import { registrationBidderLabel } from "@/lib/data/view-models/sale-registrations-tab.vm";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { saleroomCheckInErrorMessage } from "@/lib/saleroom/check-in-error-messages";
import type { OverflowAction } from "@auction/staff-ui";
import { useCallback, useState } from "react";

type Options = {
  saleId: string;
  /** The sale takes bidders in the room (onsite or hybrid): paddles and check-in apply. */
  saleroom: boolean;
  /** A hybrid sale marks guests present without a paddle; an onsite sale always gives one. */
  hybrid: boolean;
  /** The currency the sale's bid limits are held in. */
  currency?: string;
};

/**
 * What staff can do with one registration, the same from a row's `…` menu: approve, reject with a
 * reason, set a bid limit, change a paddle, check in. Each asks first; a failure stays in the dialog.
 */
export function useSaleRegistrationActions({
  saleId,
  saleroom,
  hybrid,
  currency = "GBP",
}: Options) {
  const confirm = useStaffConfirm();
  const { ask } = confirm;
  const [paddleTarget, setPaddleTarget] = useState<PaddleChangeTarget | null>(null);

  const [limitTarget, setLimitTarget] = useState<BidLimitTarget | null>(null);

  const actionsFor = useCallback(
    (row: AdminSaleRegistrationRow): OverflowAction[] => {
      const bidder = registrationBidderLabel(row);
      const actions: OverflowAction[] = [
        {
          id: "client",
          label: "Open client",
          href: `/admin/clients/${encodeURIComponent(row.userId)}`,
        },
      ];
      if (row.status === "pending") {
        actions.unshift({
          id: "approve",
          label: "Approve",
          onSelect: () =>
            ask({
              title: `Approve ${bidder}?`,
              description: "They will be able to bid in this sale.",
              confirmLabel: "Approve",
              run: () =>
                adminDecideSaleRegistrationResultAction({
                  saleId,
                  registrationId: row.id,
                  decision: "approve",
                }),
              success: `${bidder} approved`,
            }),
        });
      }
      if (row.status === "approved") {
        const limitMinor = decimalToMinorUnits(row.bidLimit);
        actions.unshift({
          id: "bid-limit",
          label: limitMinor == null ? "Set bid limit" : "Change bid limit",
          requires: SALES_ACCESS,
          onSelect: () => setLimitTarget({ registrationId: row.id, bidder, limitMinor }),
        });
      }
      if (saleroom && row.status === "approved") {
        // An approved bidder always has a paddle to change; one approved before paddles were given
        // at approval gets their first here. Neither marks them as arrived.
        actions.unshift({
          id: "paddle",
          label: row.paddleNumber == null ? "Assign paddle" : "Change paddle",
          onSelect: () =>
            setPaddleTarget({
              registrationId: row.id,
              bidder,
              paddleNumber: row.paddleNumber,
            }),
        });
        if (row.checkedInAt == null && row.paddleNumber != null) {
          // Arriving with the paddle they hold: checking in never gives them another.
          actions.unshift({
            id: "check-in",
            label: "Check in",
            onSelect: () =>
              ask({
                title: `Check in ${bidder}?`,
                description: `They are recorded as arrived and keep paddle ${row.paddleNumber}.`,
                confirmLabel: "Check in",
                run: async () => {
                  const result = await checkInBidder({
                    saleId,
                    userId: row.userId,
                    buyerLegalEntityId: row.buyerLegalEntityId,
                    assignPaddle: true,
                  });
                  return result.ok
                    ? { ok: true }
                    : {
                        ok: false,
                        error: saleroomCheckInErrorMessage(result.errorCode, result.error),
                        errorCode: result.errorCode,
                      };
                },
                success: `${bidder} checked in with paddle ${row.paddleNumber}`,
              }),
          });
        } else if (hybrid && row.checkedInAt == null) {
          actions.unshift({
            id: "present",
            label: "Mark present",
            onSelect: () =>
              ask({
                title: `Mark ${bidder} present?`,
                description: "They are recorded as attending without an in-room paddle.",
                confirmLabel: "Mark present",
                run: async () => {
                  const result = await checkInBidder({
                    saleId,
                    userId: row.userId,
                    buyerLegalEntityId: row.buyerLegalEntityId,
                    assignPaddle: false,
                  });
                  return result.ok
                    ? { ok: true }
                    : {
                        ok: false,
                        error: saleroomCheckInErrorMessage(result.errorCode, result.error),
                        errorCode: result.errorCode,
                      };
                },
                success: `${bidder} marked present`,
              }),
          });
        }
      }
      if (row.status === "pending") {
        actions.push({
          id: "reject",
          label: "Reject",
          tone: "danger",
          onSelect: () =>
            ask(rejectRegistrationRequest({ saleId, registrationId: row.id, bidder })),
        });
      }
      return actions;
    },
    [ask, saleId, saleroom, hybrid],
  );

  const dialogs = (
    <>
      {confirm.dialog}
      {limitTarget ? (
        <BidLimitDialog
          key={limitTarget.registrationId}
          saleId={saleId}
          currency={currency}
          target={limitTarget}
          onClose={() => setLimitTarget(null)}
        />
      ) : null}
      {paddleTarget ? (
        <ChangePaddleDialog
          key={paddleTarget.registrationId}
          saleId={saleId}
          target={paddleTarget}
          open
          onOpenChange={(open) => {
            if (!open) setPaddleTarget(null);
          }}
        />
      ) : null}
    </>
  );

  return { actionsFor, dialogs };
}
