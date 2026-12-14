"use client";

import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { adminAtgSaleActionResultAction } from "@/lib/actions/admin-atg";
import { ATG_CLOSE_CONFIRM_BODY, withOpenLots } from "@/lib/admin/atg/close-confirm";
import { adminSaleDetailTabHref } from "@/lib/admin/catalog-route-helpers";
import type { SaleAtgActionFacts } from "@/lib/admin/sales/sale-atg-actions";
import { notify } from "@/lib/ui/notify";
import type { OverflowAction } from "@auction/staff-ui";
import { ATG_ADMIN_ACCESS } from "@auction/types";
import { ArrowLeftRight, CircleCheck, ExternalLink, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

/** A sale ATG owns, as the ATG actions need to know it. */
export type SaleAtgTarget = {
  id: string;
  title: string;
  atg: SaleAtgActionFacts;
  /** The menu draws an icon on each item (the sale page's does; a row's does not). */
  icons?: boolean;
};

export const CHECK_ATG_STARTED = "Checking ATG. The state updates in a minute or two.";

/**
 * The actions only a sale that ATG owns has, for a row's `…` menu and the sale page. Opening the
 * sale's page on lax auctions is for everyone who can see the sale; every other action needs the
 * capability the ATG routes check, so the kit leaves it out for people who may not take it.
 * Closing asks first, as the ATG tab does; checking ATG is only a request to look again.
 */
export function useSaleAtgActions() {
  const confirm = useStaffConfirm();
  const router = useRouter();
  const { ask } = confirm;

  const check = useCallback(async (sale: SaleAtgTarget) => {
    const result = await adminAtgSaleActionResultAction(sale.id, "poll");
    if (result.ok) notify.success(CHECK_ATG_STARTED);
    else notify.error(result.error);
  }, []);

  const close = useCallback(
    (sale: SaleAtgTarget) =>
      ask({
        title: `Close ${sale.title} on ATG?`,
        description: withOpenLots(ATG_CLOSE_CONFIRM_BODY, sale.atg.openLots),
        confirmLabel: "Close auction",
        tone: "danger",
        stepUpAction: "close this auction on ATG",
        run: async () => {
          const result = await adminAtgSaleActionResultAction(sale.id, "close");
          return result.ok
            ? { ok: true }
            : { ok: false, error: result.error, errorCode: result.errorCode };
        },
        success: "Closing on ATG",
        onSuccess: () => router.refresh(),
      }),
    [ask, router],
  );

  const actionsFor = useCallback(
    (sale: SaleAtgTarget): OverflowAction[] => {
      const { atg } = sale;
      const actions: OverflowAction[] = [];
      if (atg.publicUrl) {
        const url = atg.publicUrl;
        actions.push({
          id: "atg-public",
          label: "Open on lax auctions",
          icon: ExternalLink,
          ...(sale.icons ? {} : { iconEnd: true }),
          onSelect: () => window.open(url, "_blank", "noopener,noreferrer"),
        });
      }
      actions.push({
        id: "atg-sync",
        label: "Open ATG sync",
        ...(sale.icons ? { icon: ArrowLeftRight } : {}),
        href: adminSaleDetailTabHref(sale.id, "atg"),
        requires: ATG_ADMIN_ACCESS,
      });
      if (atg.checkable) {
        actions.push({
          id: "atg-check",
          label: "Check ATG now",
          ...(sale.icons ? { icon: RefreshCw } : {}),
          onSelect: () => void check(sale),
          requires: ATG_ADMIN_ACCESS,
        });
      }
      if (atg.closable) {
        actions.push({
          id: "atg-close",
          label: "Close on ATG",
          ...(sale.icons ? { icon: CircleCheck } : {}),
          onSelect: () => close(sale),
          requires: ATG_ADMIN_ACCESS,
        });
      }
      return actions;
    },
    [check, close],
  );

  return { actionsFor, check, close, dialogs: confirm.dialog };
}
