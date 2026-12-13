import { PlainLink } from "@auction/ui/lax";
import { PrimaryCell, StaffDate, StaffMoney } from "../data/cells.js";
import type { DataColumn } from "../data/types.js";
import { StaffStatusBadge } from "../display/staff-status-badge.js";
import type { EntityOption } from "../forms/entity-picker.js";

export const Link = PlainLink;

export type KitRow = {
  id: string;
  reference: string;
  title: string;
  client: string;
  status: "open" | "paid" | "overdue";
  amountPence: number;
  at: string;
};

export const ROWS: readonly KitRow[] = [
  {
    id: "1",
    reference: "INV-1042",
    title: "Harbour at dawn",
    client: "Northbank Gallery",
    status: "overdue",
    amountPence: 645000,
    at: "2026-10-02T09:30:00Z",
  },
  {
    id: "2",
    reference: "INV-1041",
    title: "Harbour, first light",
    client: "Lena Fischer",
    status: "paid",
    amountPence: 128000,
    at: "2026-09-28T14:05:00Z",
  },
  {
    id: "3",
    reference: "INV-1040",
    title: "Salt marsh study",
    client: "Daniel Reyes",
    status: "open",
    amountPence: 41000,
    at: "2026-09-21T11:15:00Z",
  },
];

const STATUS = {
  open: { tone: "info", label: "Open" },
  paid: { tone: "success", label: "Paid" },
  overdue: { tone: "danger", label: "Overdue" },
} as const;

export const COLUMNS: readonly DataColumn<KitRow>[] = [
  {
    id: "reference",
    header: "Invoice",
    mobile: "title",
    sortable: true,
    sortValue: (row) => row.reference,
    cell: (row) => (
      <PrimaryCell href={`#${row.id}`} Link={Link} secondary={row.client}>
        {row.reference}
      </PrimaryCell>
    ),
  },
  { id: "title", header: "Lot", mobile: "detail", hideBelow: "md", cell: (row) => row.title },
  {
    id: "status",
    header: "Status",
    mobile: "badge",
    cell: (row) => <StaffStatusBadge status={STATUS[row.status]} />,
  },
  {
    id: "amount",
    header: "Amount",
    numeric: true,
    sortable: true,
    sortValue: (row) => row.amountPence,
    cell: (row) => <StaffMoney minor={row.amountPence} />,
  },
  {
    id: "at",
    header: "Issued",
    hideBelow: "lg",
    mobile: "meta",
    cell: (row) => <StaffDate value={row.at} />,
  },
];

export const OPTIONS: readonly EntityOption[] = [
  { id: "a", label: "Northbank Gallery", description: "Gallery · London" },
  { id: "b", label: "Lena Fischer", description: "Collector · Berlin" },
  { id: "c", label: "Daniel Reyes", description: "Artist · Lisbon" },
  {
    id: "d",
    label: "Harbour Editions",
    description: "Publisher",
    disabledReason: "Closed on 12 October",
  },
];
