"use client";

import { adminPaymentXeroSyncResultAction } from "@/lib/actions/admin";
import type { PaymentsStaffRow } from "@/lib/admin/finance/payments-staff-list.vm";
import { xeroSyncStatusLabel } from "@/lib/admin/xero-sync-status-presenter";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  CellLink,
  CopyableId,
  DetailPanel,
  type DetailPanelProps,
  KeyValueList,
  Notice,
  type OverflowAction,
  OverflowMenu,
  PanelSection,
  StaffButton,
  StaffDate,
  StatusBadge,
} from "@auction/staff-ui";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * A payment beside the list, in the record header pattern: lot title and status, a meta line
 * (buyer, amount, created), the same `…` menu as the row, then the summary and
 * Xero. The next money step sits in the footer; every money action opens the row's confirm dialog.
 * A payment has no page of its own yet: the panel's address (`?payment=`) is its link.
 */
export function PaymentQuickView({
  row,
  canWritePayments,
  canOpenLot,
  canOpenClient,
  panelProps,
  onCapture,
  onRefund,
  moneyActions = [],
}: {
  row: PaymentsStaffRow | null;
  canWritePayments: boolean;
  canOpenLot: boolean;
  canOpenClient: boolean;
  /** The queue panel's open state, place in the list and stepping (`useStaffQueue`). */
  panelProps: Pick<DetailPanelProps, "open" | "onOpenChange" | "queue">;
  onCapture: (row: PaymentsStaffRow) => void;
  onRefund: (row: PaymentsStaffRow) => void;
  /** The row menu's money actions, for the panel's `…`. */
  moneyActions?: readonly OverflowAction[];
}) {
  const router = useRouter();
  const [syncing, startSync] = useTransition();
  const stepUp = useAdminStepUp();
  return (
    <>
      <DetailPanel
        {...panelProps}
        title={row?.lotTitle ?? "Payment"}
        {...(row?.lotContext ? { description: row.lotContext } : {})}
        summary={
          row
            ? [
                { label: "Amount", value: row.amount, numeric: true },
                { label: "Platform fee", value: row.platformFee, numeric: true },
                {
                  label: "Buyer",
                  value: canOpenClient ? (
                    <CellLink
                      href={`/admin/clients/${encodeURIComponent(row.buyerId)}`}
                      Link={Link}
                    >
                      {row.buyer}
                    </CellLink>
                  ) : (
                    row.buyer
                  ),
                },
                ...(canOpenClient
                  ? [
                      {
                        label: "Seller",
                        value: (
                          <CellLink
                            href={`/admin/clients/${encodeURIComponent(row.sellerId)}`}
                            Link={Link}
                          >
                            Seller profile
                          </CellLink>
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Created",
                  value: row.createdAt ? <StaffDate value={row.createdAt} withTime /> : null,
                },
                {
                  label: "Fulfilment",
                  value: row.fulfilment ? (
                    <StatusBadge tone={row.fulfilment.tone}>{row.fulfilment.label}</StatusBadge>
                  ) : null,
                },
              ]
            : []
        }
        meta={
          row
            ? [
                {
                  label: "Payment ID",
                  value: <CopyableId value={row.id} label="Payment ID" className="max-w-48" />,
                },
                { label: "Buyer", value: row.buyer },
                { label: "Amount", value: row.amount },
                ...(row.createdAt
                  ? [{ label: "Created", value: <StaffDate value={row.createdAt} /> }]
                  : []),
              ]
            : []
        }
        status={
          row ? (
            <StatusBadge tone={row.statusPresentation.tone}>
              {row.statusPresentation.label}
            </StatusBadge>
          ) : null
        }
        overflow={
          row ? (
            <OverflowMenu
              size="icon-sm"
              label={`More actions for payment ${row.lotTitle}`}
              Link={Link}
              actions={[
                ...(canOpenLot
                  ? [{ id: "lot", label: "Open lot", href: `/admin/lots/${row.lotId}` }]
                  : []),
                ...(canOpenClient
                  ? [
                      {
                        id: "buyer",
                        label: "Open buyer",
                        href: `/admin/clients/${encodeURIComponent(row.buyerId)}`,
                      },
                    ]
                  : []),
                ...moneyActions,
              ]}
            />
          ) : null
        }
        footer={
          row && canWritePayments && (row.canRefund || row.canCapture) ? (
            <>
              {row.canRefund ? (
                <StaffButton variant="danger-secondary" onClick={() => onRefund(row)}>
                  Refund {row.amount}
                </StaffButton>
              ) : null}
              {row.canCapture ? (
                <StaffButton variant="primary" onClick={() => onCapture(row)}>
                  Capture {row.amount}
                </StaffButton>
              ) : null}
            </>
          ) : null
        }
      >
        {row ? (
          <>
            <PanelSection
              title="Xero"
              action={
                <StaffButton
                  size="sm"
                  variant="ghost"
                  icon={<RefreshCw aria-hidden />}
                  loading={syncing}
                  onClick={() =>
                    startSync(async () => {
                      const result = await adminPaymentXeroSyncResultAction(row.id);
                      if (!result.ok) {
                        if (stepUp.handle(result, "sync this payment with Xero")) return;
                        notify.error(result.error);
                        return;
                      }
                      notify.success("Synced from Xero");
                      router.refresh();
                    })
                  }
                >
                  Sync
                </StaffButton>
              }
            >
              {row.xero.lastError ? (
                <Notice tone="danger" title="The last sync failed" className="mb-2">
                  {row.xero.lastError}
                </Notice>
              ) : null}
              <KeyValueList
                items={[
                  {
                    label: "Invoice",
                    value: row.xero.invoiceUrl ? (
                      <CellLink href={row.xero.invoiceUrl} external>
                        {row.xero.invoiceNumber ?? "Open invoice"}
                      </CellLink>
                    ) : (
                      (row.xero.invoiceNumber ?? "Not linked yet")
                    ),
                  },
                  {
                    label: "Sync",
                    value: row.xero.syncStatus ? xeroSyncStatusLabel(row.xero.syncStatus) : null,
                  },
                ]}
              />
            </PanelSection>
          </>
        ) : null}
      </DetailPanel>
      {stepUp.dialog}
    </>
  );
}
