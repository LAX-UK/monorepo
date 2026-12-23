"use client";

import {
  type BankRefundActions,
  REAL_BANK_REFUND_ACTIONS,
} from "@/components/admin/finance/bank-refund-actions";
import {
  BankRefundApproveDialog,
  BankRefundRecordDialog,
  BankRefundWithdrawDialog,
} from "@/components/admin/finance/bank-refund-dialogs";
import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import {
  BANK_REFUNDS_DESCRIPTION,
  BANK_REFUND_COPY,
  BANK_REFUND_EMPTY_COPY,
  bankRefundHref,
  bankRefundTabs,
  bankRefundsHref,
  destinationLabel,
} from "@/lib/admin/finance/bank-refunds.vm";
import {
  type DataColumn,
  DataViews,
  ListPage,
  PrimaryCell,
  StaffButton,
  StaffDate,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { DirectBankRefundDto, DirectBankRefundStatusDto } from "@auction/validators";
import { useMemo, useState } from "react";

export type BankRefundsListProps = {
  search: Record<string, string>;
  status: DirectBankRefundStatusDto;
  refunds: DirectBankRefundDto[];
  /** The person holds finance write access; without it the page is view only. */
  canAct: boolean;
  loadError: string | null;
  /** The fixture page passes stand-ins and opens a dialog; everywhere else the real actions run. */
  actions?: BankRefundActions;
  startWithApprove?: { refund: DirectBankRefundDto; failure: string | null };
  startWithWithdraw?: DirectBankRefundDto;
};

/** What a row offers next: Approve, the reason you cannot, Record, Withdraw, or what Books answered. */
function NextStep({
  refund,
  canAct,
  onApprove,
  onRecord,
  onWithdraw,
}: {
  refund: DirectBankRefundDto;
  canAct: boolean;
  onApprove: (refund: DirectBankRefundDto) => void;
  onRecord: (refund: DirectBankRefundDto) => void;
  onWithdraw: (refund: DirectBankRefundDto) => void;
}) {
  const withdraw =
    canAct && refund.canWithdraw ? (
      <StaffButton size="sm" variant="danger-secondary" onClick={() => onWithdraw(refund)}>
        {BANK_REFUND_COPY.withdrawLabel}
      </StaffButton>
    ) : null;
  if (refund.status === "requested") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {canAct && refund.canApprove ? (
          <StaffButton size="sm" variant="secondary" onClick={() => onApprove(refund)}>
            Approve
          </StaffButton>
        ) : (
          <span className="whitespace-normal text-staff-xs text-staff-muted">
            {refund.approveRefusal ?? "A member of staff with finance access approves this."}
          </span>
        )}
        {withdraw}
      </div>
    );
  }
  if (refund.status === "approved") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {canAct && refund.canRecord ? (
          <StaffButton size="sm" variant="secondary" onClick={() => onRecord(refund)}>
            Record in Books
          </StaffButton>
        ) : (
          <span className="text-staff-xs text-staff-muted">Waiting to be paid and recorded.</span>
        )}
        {withdraw}
      </div>
    );
  }
  if (refund.status === "withdrawn") {
    return (
      <span className="whitespace-normal text-staff-xs text-staff-muted">
        Withdrawn{refund.withdrawnBy ? ` by ${refund.withdrawnBy.name}` : ""}. Its credit note can
        be asked for again.
      </span>
    );
  }
  return (
    <span className="whitespace-normal text-staff-xs text-staff-muted">
      {refund.books
        ? (refund.books.message ??
          (refund.books.outcome === "rejected" ? "Books refused it." : "In Books."))
        : "Waiting to reach Books."}
    </span>
  );
}

/**
 * Finance › Bank refunds on the staff list template: refunds paid by bank to the account the money
 * came from. One tab per stage, so a row carries no status of its own. A request starts from the
 * payment (Payments › Request bank refund), not from here; the approve, record and withdraw dialogs
 * are the same confirm dialog the other money actions use, each behind "Confirm it's you".
 */
export function BankRefundsList(props: BankRefundsListProps) {
  const { search, status, refunds, canAct } = props;
  const actions = props.actions ?? REAL_BANK_REFUND_ACTIONS;
  const { pending, navigate, Link: ListLink } = useStaffListNavigation();
  const [approving, setApproving] = useState<DirectBankRefundDto | null>(
    props.startWithApprove?.refund ?? null,
  );
  const [recording, setRecording] = useState<DirectBankRefundDto | null>(null);
  const [withdrawing, setWithdrawing] = useState<DirectBankRefundDto | null>(
    props.startWithWithdraw ?? null,
  );

  const columns = useMemo<DataColumn<DirectBankRefundDto>[]>(
    () => [
      {
        id: "creditNote",
        header: "Credit note",
        minWidth: "180px",
        mobile: "title",
        truncate: false,
        cell: (row) => (
          <PrimaryCell href={bankRefundHref(row.id)} Link={ListLink} secondary={row.reason} wrap>
            {row.creditNoteReference}
          </PrimaryCell>
        ),
      },
      {
        id: "amount",
        header: "Amount",
        width: "104px",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.amountPence,
        defaultSortDirection: "desc",
        mobile: "meta",
        cell: (row) => formatStaffMoney(row.amountPence),
      },
      {
        id: "destination",
        header: "Refund to",
        width: "168px",
        mobile: "detail",
        truncate: false,
        cell: (row) => destinationLabel(row.destination),
      },
      {
        id: "requestedBy",
        header: "Asked by",
        width: "148px",
        hideBelow: "lg",
        mobile: "hidden",
        truncate: false,
        cell: (row) => (
          <PrimaryCell secondary={undefined} wrap>
            {row.requestedBy.name}
          </PrimaryCell>
        ),
      },
      {
        id: "requestedAt",
        header: "Asked",
        width: "112px",
        sortable: true,
        sortValue: (row) => Date.parse(row.requestedAt),
        defaultSortDirection: "desc",
        hideBelow: "xl",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.requestedAt} withTime className="whitespace-normal" />,
      },
      {
        id: "next",
        header: "Next step",
        minWidth: "200px",
        mobile: "actions",
        truncate: false,
        cell: (row) => (
          <NextStep
            refund={row}
            canAct={canAct}
            onApprove={setApproving}
            onRecord={setRecording}
            onWithdraw={setWithdrawing}
          />
        ),
      },
    ],
    [canAct, ListLink],
  );

  const empty = BANK_REFUND_EMPTY_COPY[status];

  return (
    <>
      <ListPage<DirectBankRefundDto>
        title="Bank refunds"
        description={BANK_REFUNDS_DESCRIPTION}
        Link={ListLink}
        listKey="bid-admin.bank-refunds"
        access={canAct ? "full" : "read-only"}
        views={<DataViews views={bankRefundTabs(search)} activeId={status} Link={ListLink} />}
        loading={pending}
        filtered={false}
        error={
          props.loadError
            ? {
                title: "Bank refunds couldn't be loaded",
                description: props.loadError,
                onRetry: () => navigate(bankRefundsHref(search, {})),
              }
            : null
        }
        empty={{ title: empty.title, description: empty.description }}
        noResults={{ noun: "bank refunds" }}
        table={{
          label: "Bank refunds",
          columns,
          data: refunds,
          getRowId: (row) => row.id,
          rowHref: (row) => bankRefundHref(row.id),
          defaultDensity: "comfortable",
        }}
      />
      <BankRefundApproveDialog
        refund={approving}
        onOpenChange={(open) => {
          if (!open) setApproving(null);
        }}
        actions={actions}
        initialFailure={props.startWithApprove?.failure ?? null}
      />
      <BankRefundWithdrawDialog
        refund={withdrawing}
        onOpenChange={(open) => {
          if (!open) setWithdrawing(null);
        }}
        actions={actions}
      />
      <BankRefundRecordDialog
        refund={recording}
        onOpenChange={(open) => {
          if (!open) setRecording(null);
        }}
        actions={actions}
      />
    </>
  );
}
