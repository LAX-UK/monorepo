"use client";

import {
  CancelGallerySaleDialog,
  PayGallerySaleDialog,
  type ReservedGallerySale,
} from "@/components/orders/gallery-sale-dialogs.client";
import { useListNavigation } from "@/components/use-list-navigation.client";
import {
  type LoadZohoMirrorCells,
  useZohoMirrorCells,
  zohoMirrorColumn,
} from "@/components/zoho/zoho-mirror-column.client";
import { createSavedViewsPort } from "@/lib/saved-views-port.client";
import {
  GALLERY_PAYMENT_METHOD_LABELS,
  GALLERY_PAYMENT_OPTIONS,
  ORDER_CHANNEL_LABELS,
  gallerySaleStanding,
  gallerySoldInDetail,
} from "@/server/domain/gallery-sale.vm";
import { presentOrderStatus } from "@/server/domain/order-detail.vm";
import {
  ADMIN_ORDER_STATUSES,
  CREATED_PRESETS,
  HELD_ORDERS_LABEL,
  ORDER_DEFAULT_SORT,
  ORDER_LIST_PATH,
  ORDER_STATUS_LABELS,
  type OrderListQuery,
  createdRangeLabel,
  hasActiveOrderFilters,
  orderBuyerName,
  orderBuyerSecondary,
  orderListHref,
  orderListPageHref,
  orderListSortHref,
  orderMetrics,
  orderMetricsPeriod,
  orderNumber,
  orderRecordHref,
  orderSortState,
  orderTeamViews,
  sortOrderRows,
} from "@/server/domain/order-list.vm";
import {
  ADMIN_ORDER_CHANNELS,
  ADMIN_ORDER_SEARCH_MAX_LENGTH,
  type AdminGalleryPaymentMethod,
  type AdminOrderChannel,
  type AdminOrderList,
  type AdminOrderStatus,
  type AdminOrderSummary,
} from "@auction/shop-contracts";
import {
  type DataColumn,
  DataViews,
  DateRangeFilter,
  type DateRangePreset,
  FilterSheet,
  ListPage,
  MappedStatusBadge,
  PrimaryCell,
  STAFF_DEFAULT_PAGE_SIZE,
  StaffButton,
  StaffDate,
  StatusBadge,
  TableSearch,
  daysBefore,
  formatGbp,
  londonToday,
  searchChipLabel,
  toast,
  useSavedViews,
} from "@auction/staff-ui";
import { Banknote, CircleX, Copy, Download, Receipt, ShoppingBag } from "@auction/staff-ui/icons";
import { toDecimalAmount } from "@auction/ui/lib/money-parse";
import Link from "next/link";
import { type ReactNode, useCallback, useMemo, useState } from "react";

const ORDER_METRIC_ICONS: Record<string, ReactNode> = {
  paid: <Banknote />,
  orders: <ShoppingBag />,
  average: <Receipt />,
};

type OrderRow = AdminOrderList["items"][number];

const ORDERS_LIST_KEY = "lax-admin.orders";

/** Z1: the Zoho column is there for whoever wants it, hidden until shown from Display (TBL-12). */
const DEFAULT_HIDDEN_COLUMNS = ["zoho"] as const;

/**
 * The columns Orders had before the Zoho column. A browser that saved a column choice back then
 * kept a plain array of hidden ids; read against these, the Zoho column stays hidden for it.
 */
const LEGACY_COLUMN_IDS = ["order", "status", "buyer", "total", "created"] as const;

const STATUS_VIEWS = ["paid", "pending_payment", "partially_refunded", "refunded"] as const;

/** The created-date presets, counted in whole UK days ending today. */
const CREATED_RANGE_PRESETS: DateRangePreset[] = CREATED_PRESETS.map((preset) => ({
  id: preset.id,
  label: preset.label,
  range: (today: string) => ({ from: daysBefore(today, preset.days - 1), to: today }),
}));

export function ordersCsv(rows: readonly OrderRow[]): string {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  // The channel, payment method and reference let finance match gallery sales to the terminal.
  const header = [
    "Order",
    "Buyer",
    "Email",
    "Status",
    "Total",
    "Created",
    "Channel",
    "Gallery sale",
    "Payment method",
    "Payment reference",
  ];
  const lines = rows.map((row) =>
    [
      orderNumber(row.orderId, row.reference),
      orderBuyerName(row),
      row.buyerEmail ?? "",
      ORDER_STATUS_LABELS[row.status as AdminOrderStatus] ?? row.status,
      toDecimalAmount(row.totalPence),
      row.createdAt,
      ORDER_CHANNEL_LABELS[row.salesChannel ?? "shop"],
      // Reserved, Sold, Refunded, Partly refunded or Cancelled: refunds are read from the order.
      gallerySaleStanding(row) ?? "",
      row.gallerySale?.paymentMethod
        ? GALLERY_PAYMENT_METHOD_LABELS[row.gallerySale.paymentMethod]
        : "",
      row.gallerySale?.paymentReference ?? "",
    ]
      .map(String)
      .map(quote)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * The orders list on the staff list template: status views (with counts) and saved views, search,
 * a status filter, the created date as the period, bulk export and copy, and a `…` menu on each
 * row. A row opens the order's page; every filter and the sort are in the URL, so a view can be
 * shared and Back finds the list as it was.
 */
export function OrderList({
  query,
  page,
  summary = null,
  now,
  loadZohoMirror,
  canChangeGallerySales = false,
}: {
  query: OrderListQuery;
  /** The staff member may change orders, so may record a gallery sale's payment or cancel it. */
  canChangeGallerySales?: boolean;
  page: AdminOrderList;
  /** Paid totals and orders placed over the last 30 days; null when they could not be loaded. */
  summary?: AdminOrderSummary | null;
  /** The server's clock, so presets match on the server and in the browser. */
  now: string;
  /** Reads the page's Zoho badges; the server action unless a test gives its own. */
  loadZohoMirror?: LoadZohoMirrorCells;
}) {
  const { pending, navigate, Link: ListLink } = useListNavigation();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [galleryAction, setGalleryAction] = useState<{
    kind: "pay" | "cancel";
    sale: ReservedGallerySale;
  } | null>(null);
  const port = useMemo(() => createSavedViewsPort(ORDERS_LIST_KEY), []);
  const saved = useSavedViews(ORDERS_LIST_KEY, port, { legacyStorageKey: "staff.views.orders" });
  const filtered = hasActiveOrderFilters(query);
  const serverNow = useMemo(() => new Date(now), [now]);
  const today = londonToday(serverNow);
  const teamViews = useMemo(() => orderTeamViews(serverNow), [serverNow]);
  const total = Object.values(page.counts).reduce((sum, count) => sum + count, 0);
  const currentQuery = orderListHref(query).split("?")[1] ?? "";
  const sort = orderSortState(query);
  const rows = useMemo(() => sortOrderRows(page.items, orderSortState(query)), [page.items, query]);
  const rowHref = useCallback((row: OrderRow) => orderRecordHref(query, row.orderId), [query]);
  const orderIds = useMemo(() => page.items.map((row) => row.orderId), [page.items]);
  const zohoMirror = useZohoMirrorCells("order", orderIds, loadZohoMirror);

  const views = [
    { id: "all", label: "All", href: orderListHref(query, { status: null }), count: total },
    ...STATUS_VIEWS.map((status) => ({
      id: status,
      label: ORDER_STATUS_LABELS[status],
      href: orderListHref(query, { status }),
      count: page.counts[status] ?? 0,
    })),
  ];

  const exportRows = (rows: readonly OrderRow[]) => {
    download(`orders-${londonToday(serverNow)}.csv`, ordersCsv(rows));
    toast.success(`Exported ${rows.length} ${rows.length === 1 ? "order" : "orders"}`);
  };

  const columns = useMemo<DataColumn<OrderRow>[]>(
    () => [
      {
        id: "order",
        header: "Order",
        width: "112px",
        mobile: "title",
        truncate: false,
        cell: (row) => (
          <span className="tabular-nums">
            <PrimaryCell href={rowHref(row)} Link={Link}>
              {orderNumber(row.orderId, row.reference)}
            </PrimaryCell>
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        width: "148px",
        mobile: "badge",
        truncate: false,
        cell: (row) => (
          <span className="flex flex-col items-start gap-1">
            <MappedStatusBadge status={row.status} present={presentOrderStatus} />
            {row.gallerySale?.status === "reserved" ? (
              <StatusBadge tone="warning" title="Reserved for the buyer until paid in full">
                Reserved
              </StatusBadge>
            ) : null}
            {row.heldOutOfSweep ? (
              <StatusBadge tone="warning" title={HELD_ORDERS_LABEL}>
                Held
              </StatusBadge>
            ) : null}
          </span>
        ),
      },
      {
        id: "buyer",
        header: "Buyer",
        mobile: "meta",
        cell: (row) => (
          <PrimaryCell secondary={orderBuyerSecondary(row)}>
            <span className="font-normal">{orderBuyerName(row)}</span>
          </PrimaryCell>
        ),
      },
      {
        id: "channel",
        header: "Sold in",
        width: "200px",
        hideBelow: "md",
        mobile: "meta",
        cell: (row) =>
          row.salesChannel === "gallery" ? (
            <PrimaryCell secondary={gallerySoldInDetail(row, serverNow)}>
              <span className="font-normal">{ORDER_CHANNEL_LABELS.gallery}</span>
            </PrimaryCell>
          ) : (
            ORDER_CHANNEL_LABELS[row.salesChannel ?? "shop"]
          ),
      },
      {
        id: "total",
        header: "Total",
        width: "112px",
        numeric: true,
        sortable: true,
        defaultSortDirection: "desc",
        mobile: "meta",
        cell: (row) => formatGbp(row.totalPence),
      },
      {
        id: "created",
        header: "Created",
        width: "176px",
        sortable: true,
        defaultSortDirection: "desc",
        hideBelow: "lg",
        mobile: "meta",
        truncate: false,
        cell: (row) => <StaffDate value={row.createdAt} withTime />,
      },
      zohoMirrorColumn<OrderRow>(zohoMirror, (row) => row.orderId),
    ],
    [rowHref, zohoMirror, serverNow],
  );

  const createdLabel = createdRangeLabel(query);
  const activeFilters = [
    ...(query.q
      ? [
          {
            id: "q",
            label: searchChipLabel(query.q),
            onRemove: () => navigate(orderListHref(query, { q: null })),
          },
        ]
      : []),
    ...(query.status
      ? [
          {
            id: "status",
            label: `Status: ${ORDER_STATUS_LABELS[query.status]}`,
            onRemove: () => navigate(orderListHref(query, { status: null })),
          },
        ]
      : []),
    ...(query.refund
      ? [
          {
            id: "refund",
            label: "Failed refunds",
            onRemove: () => navigate(orderListHref(query, { refund: null })),
          },
        ]
      : []),
    ...(query.checkout
      ? [
          {
            id: "checkout",
            label: HELD_ORDERS_LABEL,
            onRemove: () => navigate(orderListHref(query, { checkout: null })),
          },
        ]
      : []),
    ...(query.channel
      ? [
          {
            id: "channel",
            label: `Sold in: ${ORDER_CHANNEL_LABELS[query.channel]}`,
            onRemove: () => navigate(orderListHref(query, { channel: null, payment: null })),
          },
        ]
      : []),
    ...(query.payment
      ? [
          {
            id: "payment",
            label: `Paid by: ${GALLERY_PAYMENT_METHOD_LABELS[query.payment]}`,
            onRemove: () => navigate(orderListHref(query, { payment: null })),
          },
        ]
      : []),
    ...(createdLabel
      ? [
          {
            id: "created",
            label: createdLabel,
            onRemove: () => navigate(orderListHref(query, { from: null, to: null })),
          },
        ]
      : []),
  ];

  return (
    <>
      <ListPage<OrderRow>
        title="Orders"
        description="Every Shop, lax art and gallery order, newest first. Open one to refund, update fulfilment or send it to production."
        {...(summary
          ? {
              metrics: {
                label: "Orders summary",
                period: orderMetricsPeriod(summary),
                items: orderMetrics(summary).map((metric) => ({
                  ...metric,
                  icon: ORDER_METRIC_ICONS[metric.id],
                })),
              },
            }
          : {})}
        Link={ListLink}
        listKey="orders"
        exportAction={
          page.items.length > 0 ? (
            <StaffButton
              size="sm"
              variant="secondary"
              icon={<Download aria-hidden />}
              onClick={() => exportRows(page.items)}
            >
              Export page
            </StaffButton>
          ) : null
        }
        views={
          <DataViews
            views={views}
            activeId={query.status ?? "all"}
            Link={ListLink}
            team={teamViews}
            saved={saved}
            savedHref={(view) => `${ORDER_LIST_PATH}?${view.query}`}
            currentQuery={filtered ? currentQuery : ""}
          />
        }
        search={
          <TableSearch
            key={query.q ?? ""}
            fullWidth
            label="Search orders"
            placeholder="Search by order number, buyer name or email"
            value={query.q ?? ""}
            onSearch={(q) =>
              navigate(
                orderListHref(query, { q: q.slice(0, ADMIN_ORDER_SEARCH_MAX_LENGTH) || null }),
              )
            }
          />
        }
        filters={
          <FilterSheet
            title="Filter orders"
            today={today}
            sections={[
              {
                kind: "radio",
                id: "status",
                label: "Status",
                anyLabel: "Any status",
                options: ADMIN_ORDER_STATUSES.map((status) => ({
                  value: status,
                  label: ORDER_STATUS_LABELS[status],
                  ...(page.counts[status] !== undefined ? { count: page.counts[status] } : {}),
                })),
                value: query.status ?? "",
              },
              {
                kind: "radio",
                id: "channel",
                label: "Sold in",
                anyLabel: "Anywhere",
                options: ADMIN_ORDER_CHANNELS.map((channel) => ({
                  value: channel,
                  label: ORDER_CHANNEL_LABELS[channel],
                })),
                value: query.channel ?? "",
              },
              {
                kind: "radio",
                id: "payment",
                label: "Gallery payment",
                anyLabel: "Any payment",
                options: GALLERY_PAYMENT_OPTIONS.map((option) => ({ ...option })),
                value: query.payment ?? "",
              },
            ]}
            onApply={(values) => {
              const payment = (values.payment as AdminGalleryPaymentMethod | "") || null;
              navigate(
                orderListHref(query, {
                  status: (values.status as AdminOrderStatus | "") || null,
                  // A payment method is a gallery sale's, so it narrows to the gallery.
                  channel: payment ? "gallery" : (values.channel as AdminOrderChannel | "") || null,
                  payment,
                }),
              );
            }}
          />
        }
        period={
          <DateRangeFilter
            label="Created"
            today={today}
            presets={CREATED_RANGE_PRESETS}
            value={{ from: query.from ?? "", to: query.to ?? "" }}
            onChange={(range) =>
              navigate(orderListHref(query, { from: range.from || null, to: range.to || null }))
            }
          />
        }
        activeFilters={activeFilters}
        onClearFilters={() => navigate(ORDER_LIST_PATH)}
        loading={pending}
        filtered={filtered}
        empty={{
          illustration: "parcel",
          title: "No orders yet",
          description: "Orders appear here as soon as a customer completes checkout.",
        }}
        noResults={{ noun: "orders" }}
        table={{
          columns,
          data: rows,
          getRowId: (row) => row.orderId,
          // The first cell carries a second line, which needs 44px rows.
          defaultDensity: "comfortable",
          defaultHiddenColumns: DEFAULT_HIDDEN_COLUMNS,
          legacyColumnIds: LEGACY_COLUMN_IDS,
          defaultSort: ORDER_DEFAULT_SORT,
          // The sort orders the page already loaded; it is in the URL so Back keeps it.
          sort,
          onSortChange: (next) => navigate(orderListSortHref(query, next)),
          rowHref,
          selectedIds: selected,
          onSelectedIdsChange: setSelected,
          bulkNoun: { one: "order", other: "orders" },
          bulkActions: (rows) => (
            <>
              <StaffButton
                size="sm"
                variant="ghost"
                icon={<Download aria-hidden />}
                onClick={() => exportRows(rows)}
              >
                Export CSV
              </StaffButton>
              <StaffButton
                size="sm"
                variant="ghost"
                icon={<Copy aria-hidden />}
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(
                      rows.map((row) => orderNumber(row.orderId, row.reference)).join("\n"),
                    )
                    .then(() => toast.success("Order numbers copied"));
                }}
              >
                Copy numbers
              </StaffButton>
            </>
          ),
          rowActions: {
            label: (row) => `Actions for order ${orderNumber(row.orderId, row.reference)}`,
            actions: (row) => [
              { id: "open", label: "Open order", href: rowHref(row) },
              ...(canChangeGallerySales && row.gallerySale?.status === "reserved"
                ? [
                    {
                      id: "gallery-pay",
                      label: "Record full payment…",
                      icon: Banknote,
                      onSelect: () => setGalleryAction({ kind: "pay", sale: reservedSale(row) }),
                    },
                    {
                      id: "gallery-cancel",
                      label: "Cancel reserved sale…",
                      icon: CircleX,
                      onSelect: () => setGalleryAction({ kind: "cancel", sale: reservedSale(row) }),
                    },
                  ]
                : []),
              {
                id: "copy",
                label: "Copy order number",
                onSelect: () => {
                  void navigator.clipboard
                    ?.writeText(orderNumber(row.orderId, row.reference))
                    .then(() => toast.success("Order number copied"));
                },
              },
            ],
          },
        }}
        pageSize={{
          value: query.limit ? Number(query.limit) : STAFF_DEFAULT_PAGE_SIZE,
          onChange: (size) =>
            navigate(
              orderListHref(query, {
                limit: size === STAFF_DEFAULT_PAGE_SIZE ? null : String(size),
              }),
            ),
        }}
        pagination={
          page.items.length > 0
            ? {
                summary: `${page.items.length} ${page.items.length === 1 ? "order" : "orders"} on this page`,
                prevHref: query.cursor ? orderListHref(query) : null,
                prevLabel: "First page",
                nextHref: page.nextCursor ? orderListPageHref(query, page.nextCursor) : null,
              }
            : null
        }
      />
      {galleryAction?.kind === "pay" ? (
        <PayGallerySaleDialog sale={galleryAction.sale} onClose={() => setGalleryAction(null)} />
      ) : null}
      {galleryAction?.kind === "cancel" ? (
        <CancelGallerySaleDialog sale={galleryAction.sale} onClose={() => setGalleryAction(null)} />
      ) : null}
    </>
  );
}

/** A Reserved gallery sale's row, as its payment and cancel dialogs show it. */
function reservedSale(row: OrderRow): ReservedGallerySale {
  return {
    orderId: row.orderId,
    orderNumber: orderNumber(row.orderId, row.reference),
    totalPence: row.totalPence,
    buyerName: orderBuyerName(row),
    paymentMethod: row.gallerySale?.paymentMethod ?? null,
    paymentReference: row.gallerySale?.paymentReference ?? null,
  };
}
