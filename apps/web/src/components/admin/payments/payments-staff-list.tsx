"use client";

import { usePaymentBankRefundActions } from "@/components/admin/payments/payment-bank-refund-actions";
import { usePaymentMoneyActions } from "@/components/admin/payments/payment-money-actions";
import { PaymentQuickView } from "@/components/admin/payments/payment-quick-view";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import { useStaffQueue } from "@/components/admin/staff/use-staff-queue";
import { ExportButton } from "@/components/exports/export-button";
import {
  PAYMENTS_LIST_PATH,
  PAYMENT_FULFILMENT_FILTERS,
  PAYMENT_XERO_FILTERS,
  type PaymentsListSearch,
  type PaymentsStaffRow,
  type PaymentsViewId,
  paymentPanelHref,
  paymentsAttention,
  paymentsFilterChips,
  paymentsListHref,
  paymentsMetrics,
  paymentsMetricsPeriod,
  paymentsTeamViews,
  paymentsViews,
} from "@/lib/admin/finance/payments-staff-list.vm";
import { createSavedViewsPort } from "@/lib/admin/saved-views-port";
import type { AdminPaymentsSummary } from "@/lib/data/http/admin-payments.types";
import {
  CellLink,
  type DataColumn,
  DataViews,
  FilterSheet,
  ListPage,
  PrimaryCell,
  StaffDate,
  StatusBadge,
  TableSearch,
  staffButtonVariants,
  useSavedViews,
} from "@auction/staff-ui";
import { Banknote, CircleCheck, Hourglass, Undo2 } from "@auction/staff-ui/icons";
import Link from "next/link";
import { type ReactNode, useCallback, useMemo } from "react";

const PAYMENT_METRIC_ICONS: Record<string, ReactNode> = {
  volume: <Banknote />,
  awaiting: <Hourglass />,
  captured: <CircleCheck />,
  refunded: <Undo2 />,
};

export type PaymentsStaffListProps = {
  search: PaymentsListSearch;
  view: PaymentsViewId;
  rows: PaymentsStaffRow[];
  summary: AdminPaymentsSummary;
  attentionCounts: { manualReviewCount: number; disputesOpen: number };
  canWritePayments: boolean;
  /** Finance write access: may record a payment's sending account and ask for a bank refund. */
  canBankRefund?: boolean;
  /** The fixture page passes stand-ins and opens a bank-refund dialog; elsewhere the real ones run. */
  bankRefund?: Parameters<typeof usePaymentBankRefundActions>[0]["actions"];
  bankRefundStart?: Parameters<typeof usePaymentBankRefundActions>[0]["initial"];
  /** Lot and client pages need their own capability; without it names show as plain text. */
  canOpenLot: boolean;
  canOpenClient: boolean;
  exportFilters: Record<string, unknown>;
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  loadError: string | null;
  /** What the action that sent staff here has to say, shown under the header. */
  notice?: ReactNode;
};

/**
 * Bid's payments on the staff list template: status views with the manual review queue beside
 * them, search, fulfilment and Xero filters, a summary of the matching payments, and capture and refund from
 * each row's `…` menu or the record panel, always through a confirm dialog with the amount.
 */
export function PaymentsStaffList(props: PaymentsStaffListProps) {
  const { search, rows, canOpenLot, canOpenClient } = props;
  const { pending, navigate, Link: ListLink } = useStaffListNavigation();
  const panelHref = useCallback((id: string | null) => paymentPanelHref(search, id), [search]);
  const port = useMemo(() => createSavedViewsPort("bid-admin.payments"), []);
  const saved = useSavedViews("bid-admin.payments", port);
  const teamViews = useMemo(() => paymentsTeamViews(), []);
  const currentQuery = paymentsListHref(search, {}).split("?")[1] ?? "";
  const money = usePaymentMoneyActions({ canWritePayments: props.canWritePayments });
  const bank = usePaymentBankRefundActions({
    canBankRefund: props.canBankRefund ?? false,
    ...(props.bankRefund ? { actions: props.bankRefund } : {}),
    ...(props.bankRefundStart ? { initial: props.bankRefundStart } : {}),
  });
  const q = typeof search.q === "string" ? search.q : "";
  const status = typeof search.status === "string" ? search.status : "";
  const fulfilment =
    typeof search.fulfilment === "string" ? search.fulfilment.split(",").filter(Boolean) : [];
  const xero = typeof search.xero === "string" ? search.xero : "";
  const filtered = Boolean(q || status || fulfilment.length > 0 || xero);

  const columns = useMemo<DataColumn<PaymentsStaffRow>[]>(
    () => [
      {
        id: "lot",
        header: "Lot",
        mobile: "title",
        cell: (row) => (
          <PrimaryCell href={panelHref(row.id)} Link={Link} secondary={row.lotContext}>
            {row.lotTitle}
          </PrimaryCell>
        ),
      },
      {
        id: "status",
        header: "Status",
        width: "136px",
        mobile: "badge",
        truncate: false,
        cell: (row) => (
          <StatusBadge tone={row.statusPresentation.tone}>
            {row.statusPresentation.label}
          </StatusBadge>
        ),
      },
      {
        id: "buyer",
        header: "Buyer",
        width: "22%",
        mobile: "meta",
        cell: (row) =>
          canOpenClient ? (
            <CellLink href={`/admin/clients/${encodeURIComponent(row.buyerId)}`} Link={Link}>
              {row.buyer}
            </CellLink>
          ) : (
            row.buyer
          ),
      },
      {
        id: "amount",
        header: "Amount",
        width: "128px",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.amountPence,
        defaultSortDirection: "desc",
        mobile: "meta",
        cell: (row) => row.amount,
      },
      {
        id: "fulfilment",
        header: "Fulfilment",
        width: "184px",
        hideBelow: "xl",
        mobile: "hidden",
        truncate: false,
        cell: (row) =>
          row.fulfilment ? (
            <StatusBadge tone={row.fulfilment.tone}>{row.fulfilment.label}</StatusBadge>
          ) : null,
      },
      {
        id: "xero",
        header: "Xero invoice",
        width: "128px",
        hideBelow: "lg",
        mobile: "hidden",
        cell: (row) =>
          row.xero.invoiceUrl ? (
            <CellLink href={row.xero.invoiceUrl} external>
              {row.xero.invoiceNumber ?? "Invoice"}
            </CellLink>
          ) : (
            row.xero.invoiceNumber
          ),
      },
      {
        id: "created",
        header: "Created",
        width: "120px",
        sortable: true,
        sortValue: (row) => row.createdAt,
        defaultSortDirection: "desc",
        hideBelow: "md",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.createdAt} />,
      },
    ],
    [panelHref, canOpenClient],
  );
  // A work queue (PRD-7): the panel's address is `?payment=`, and J and K step in the order shown.
  const panel = useStaffQueue({
    param: "payment",
    rows,
    getId: paymentId,
    initialId: typeof search.payment === "string" ? search.payment : null,
    hrefFor: panelHref,
    localSort: { columns, defaultSort: { columnId: "created", direction: "desc" } },
    noun: "payment",
  });

  const activeFilters = paymentsFilterChips(search).map((chip) => ({
    id: chip.id,
    label: chip.label,
    onRemove: () => navigate(chip.clearHref),
  }));
  // Clearing filters keeps the status view: the tab is where status is chosen.
  const clearHref = paymentsListHref(search, { q: null, fulfilment: null, xero: null });
  const openRow = panel.record;

  return (
    <>
      <ListPage<PaymentsStaffRow>
        title="Payments"
        description="Buyer payments for won lots. Capture held payments, refund captured ones and check their Xero invoices."
        Link={ListLink}
        listKey="bid-admin.payments"
        exportAction={
          <ExportButton
            entityType="payments"
            filters={props.exportFilters}
            className={staffButtonVariants({ variant: "secondary", size: "sm" })}
          />
        }
        attention={paymentsAttention(search, props.attentionCounts, props.view)}
        metrics={{
          label: "Payments summary",
          period: paymentsMetricsPeriod(props.summary, filtered),
          items: paymentsMetrics(props.summary, search).map((metric) => ({
            ...metric,
            icon: PAYMENT_METRIC_ICONS[metric.id],
          })),
        }}
        views={
          <DataViews
            views={paymentsViews(search, props.attentionCounts.manualReviewCount)}
            activeId={props.view}
            Link={ListLink}
            team={teamViews}
            saved={saved}
            savedHref={(view) => `${PAYMENTS_LIST_PATH}?${view.query}`}
            currentQuery={currentQuery}
          />
        }
        search={
          <TableSearch
            key={q}
            fullWidth
            label="Search payments"
            placeholder="Search by lot, buyer or payment ID"
            value={q}
            onSearch={(next) => navigate(paymentsListHref(search, { q: next || null }))}
          />
        }
        filters={
          <FilterSheet
            title="Filter payments"
            description="Status is set by the tabs above the list."
            sections={[
              {
                kind: "checklist",
                id: "fulfilment",
                label: "Lot fulfilment",
                options: PAYMENT_FULFILMENT_FILTERS,
                value: fulfilment,
              },
              {
                kind: "radio",
                id: "xero",
                label: "Xero invoice",
                anyLabel: "Any",
                options: PAYMENT_XERO_FILTERS,
                value: xero,
              },
            ]}
            onApply={(values) => {
              const nextFulfilment = (values.fulfilment as readonly string[]) ?? [];
              navigate(
                paymentsListHref(search, {
                  fulfilment: nextFulfilment.length > 0 ? nextFulfilment.join(",") : null,
                  xero: (values.xero as string) || null,
                }),
              );
            }}
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() => navigate(clearHref)}
        loading={pending}
        notice={props.notice}
        filtered={filtered}
        error={
          props.loadError
            ? {
                description: props.loadError,
                onRetry: () => navigate(paymentsListHref(search, {})),
              }
            : null
        }
        empty={{
          title: "No payments yet",
          description: "Payments appear here when a buyer checks out a won lot.",
        }}
        noResults={{ noun: "payments" }}
        table={{
          columns,
          ...panel.table,
          getRowId: paymentId,
          // The lot cell carries a second line (lot number and sale), which needs 44px rows.
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["xero"],
          rowActions: {
            label: (row) => `Actions for payment ${row.lotTitle}`,
            actions: (row) => [
              { id: "open", label: "Open details", onSelect: () => panel.open(row.id) },
              ...(canOpenLot
                ? [{ id: "lot", label: "Open lot", href: `/admin/lots/${row.lotId}` }]
                : []),
              ...money.actionsFor(row),
              ...bank.actionsFor(row),
            ],
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(paymentsListHref(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      <PaymentQuickView
        row={openRow}
        canWritePayments={props.canWritePayments}
        canOpenLot={canOpenLot}
        canOpenClient={canOpenClient}
        panelProps={panel.panelProps}
        onCapture={money.capture}
        onRefund={money.refund}
        moneyActions={openRow ? [...money.actionsFor(openRow), ...bank.actionsFor(openRow)] : []}
      />
      {money.dialogs}
      {bank.dialogs}
    </>
  );
}

function paymentId(row: PaymentsStaffRow): string {
  return row.id;
}
