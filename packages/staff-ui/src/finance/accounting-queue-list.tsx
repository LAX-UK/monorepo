"use client";

import {
  ACCOUNTING_LOCKED_PERIOD_ACKNOWLEDGEMENT,
  ACCOUNTING_LOCKED_PERIOD_TEXT,
  type AccountingBookTodayResult,
  type AccountingLastSent,
  type AccountingQueueTab,
  type AccountingReleaseResult,
  type AccountingTryAgainResult,
} from "@auction/types";
import { Notice, type LinkComponent as StaffLinkComponent, StatusBadge } from "@auction/ui/lax";
import { type ReactNode, useCallback, useId, useMemo, useState, useTransition } from "react";
import { PrimaryCell, StaffDate } from "../data/cells.js";
import { DataViews, TableSearch } from "../data/toolbar.js";
import type { DataColumn } from "../data/types.js";
import { KeyValueList } from "../display/key-value-list.js";
import { RelativeTime } from "../display/relative-time.js";
import { ConfirmActionDialog } from "../panels/staff-dialog.js";
import type { useStaffStepUp } from "../panels/step-up.js";
import { ChoiceRow, StaffCheckbox } from "../primitives/choice.js";
import { ListPage } from "../templates/list-page.js";
import { AccountingDetailsSheet } from "./accounting-details-sheet.js";
import {
  type AccountingNotifier,
  MetaLine,
  PartFundedNotice,
  ProblemCell,
  RowAction,
  type RowActionKind,
  UnattributedRefundsNotice,
  hasProblemCell,
  rowMenuActions,
} from "./accounting-queue-cells.js";
import {
  ACCOUNTING_DESCRIPTION,
  ACCOUNTING_EMPTY_COPY,
  ACCOUNTING_REHEARSAL_NOTICE,
  type AccountingHref,
  type AccountingPartFundedRow,
  type AccountingSearch,
  type AccountingStaffRow,
  type AccountingUnattributedRow,
  accountingTabs,
  bookTodayCopy,
  bookTodayToast,
  lockedPeriodTitle,
  releaseCopy,
  releaseToast,
  tryAgainCopy,
  tryAgainToast,
} from "./accounting-queue.vm.js";

/** What an action answers: done, or why not. The apps' action results fit it as they are. */
export type AccountingActionResult<T> =
  | { ok: true; data?: T }
  | {
      ok: false;
      error: string;
      status?: number;
      errorCode?: string;
      meta?: Record<string, unknown>;
    };

export type AccountingActionInput = { documentId: string; idempotencyKey?: string };

/** What a person can do to a document; each app supplies its own server calls. */
export type AccountingQueueActions = {
  tryAgain: (
    input: AccountingActionInput,
  ) => Promise<AccountingActionResult<AccountingTryAgainResult>>;
  release: (
    input: AccountingActionInput,
  ) => Promise<AccountingActionResult<AccountingReleaseResult>>;
  /** `date`: the day the person confirmed, "YYYY-MM-DD". */
  bookToday: (
    input: AccountingActionInput & { date: string },
  ) => Promise<AccountingActionResult<AccountingBookTodayResult>>;
};

/**
 * What the screen needs from the app around it, so it knows no router, route, toast or sign-in
 * flow of its own: the app builds links, navigates, runs the actions, answers a stale sign-in and
 * raises toasts.
 */
export type AccountingQueuePorts = {
  /** Builds a link to this page with some of its URL state changed. */
  href: AccountingHref;
  /** The list's transition-aware navigation (see the app's list navigation hook). */
  navigation: { pending: boolean; navigate: (href: string) => void; Link: StaffLinkComponent };
  actions: AccountingQueueActions;
  /** Opens the app's "confirm it's you" dialog when an action is refused for a stale sign-in. */
  stepUp: Pick<ReturnType<typeof useStaffStepUp>, "handle" | "dialog">;
  notify: AccountingNotifier;
  /** Reloads the page's data once an action has gone through. */
  refresh: () => void;
};

export type AccountingQueueListProps = {
  ports: AccountingQueuePorts;
  /** Stable key for this list's saved view and column settings, one per admin. */
  listKey: string;
  /** The company whose documents these are, named once in the header ("London Art Exchange Ltd"). */
  companyName?: string;
  search: AccountingSearch;
  tab: AccountingQueueTab;
  rows: AccountingStaffRow[];
  counts: Record<AccountingQueueTab, number>;
  /** How many documents reached Books today (London time); the Issued tab's count. */
  issuedToday: number;
  /** The latest document issued (or rehearsed) for the company; null when none. */
  lastSent: AccountingLastSent | null;
  /** The toolbar reference search, as typed. */
  reference: string;
  /** The search holds something that is not a LAX reference. */
  referenceError: string | null;
  pageSize: number;
  pagination: { summary: string; prevHref: string | null; nextHref: string | null } | null;
  /** A reference search is in force. */
  filtered: boolean;
  loadError: string | null;
  /** The person holds the finance write permission; without it the page is view only. */
  canAct: boolean;
  /** Some rows were prepared in rehearsal, so nothing reached Books. */
  rehearsal: boolean;
  /** Stored documents that could not be read back; counted, not listed. */
  unreadable: number;
  /** Bank transfers part received: listed for reconciliation, never sent to Books. */
  partFunded?: AccountingPartFundedRow[];
  /** "Pay several" refunds waiting to be assigned: no Books document until they are. */
  unattributed?: AccountingUnattributedRow[];
  /** The Books connection card, built by the page; shown above the queue. */
  booksConnection?: ReactNode;
};

/**
 * Finance › Accounting on the staff list template: what LAX sends to Zoho Books for one company,
 * one tab per stage (needs a person, failed, waiting, in Books). "Try again" sends the
 * same document under the same LAX reference, after a confirm; "Book on today's date" does the
 * same for a locked-period refusal, dated today; "Release" queues a parked one once
 * its reason is settled (the API checks that against the stored rows). All are offered only to
 * people with the finance write permission and only where the document's state allows it. The header names the
 * source and when it last reached Books; a row opens a details sheet, and each row's main action
 * is a visible button as well as an entry in its … menu.
 */
export function AccountingQueueList(props: AccountingQueueListProps) {
  const { search, rows, tab, canAct, ports } = props;
  const { href, actions, notify, stepUp, refresh } = ports;
  const { pending, navigate, Link: ListLink } = ports.navigation;
  const [confirming, setConfirming] = useState<{
    row: AccountingStaffRow;
    key: string;
    /** Try a refused document again, book it on today's date, or release a parked one. */
    action: RowActionKind;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [details, setDetails] = useState<AccountingStaffRow | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const acknowledgeId = useId();

  const askTryAgain = useCallback((row: AccountingStaffRow) => {
    setFailure(null);
    setAcknowledged(false);
    setConfirming({ row, key: crypto.randomUUID(), action: "try_again" });
  }, []);
  const askRelease = useCallback((row: AccountingStaffRow) => {
    setFailure(null);
    setAcknowledged(false);
    setConfirming({ row, key: crypto.randomUUID(), action: "release" });
  }, []);

  const askBookToday = useCallback((row: AccountingStaffRow) => {
    setFailure(null);
    setAcknowledged(false);
    setConfirming({ row, key: crypto.randomUUID(), action: "book_today" });
  }, []);

  // The longer action label needs a wider column, only while a row offers it.
  const actionWidth = canAct && rows.some((row) => row.bookToday) ? "184px" : "104px";

  const columns = useMemo<DataColumn<AccountingStaffRow>[]>(
    () => [
      {
        id: "document",
        header: "Document",
        width: "172px",
        mobile: "title",
        truncate: false, // the LAX reference is read whole: it wraps, never cut
        cell: (row) => (
          <PrimaryCell secondary={row.kind} wrap>
            {row.reference}
          </PrimaryCell>
        ),
      },
      {
        id: "state",
        header: "Status",
        // Wide enough for "Waiting for the accountant" on one line, with room before the next
        // column so the badge never sits against "Last problem".
        width: "188px",
        mobile: "meta",
        truncate: false,
        cell: (row) => (
          <span className="inline-block pr-3">
            <StatusBadge tone={row.state.tone}>{row.state.label}</StatusBadge>
          </span>
        ),
      },
      {
        id: "problem",
        header: tab === "issued" ? "In Books" : "Last problem",
        minWidth: "180px", // matters most after Document, so it takes the spare room
        truncate: false,
        mobile: "detail",
        cell: (row) =>
          hasProblemCell(row, tab === "issued") ? (
            <ProblemCell row={row} issued={tab === "issued"} />
          ) : null,
      },
      {
        id: "amount",
        header: "Amount",
        width: "96px",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.grossPence,
        defaultSortDirection: "desc",
        mobile: "meta",
        cell: (row) => row.amount,
      },
      {
        id: "attempts",
        header: "Attempts",
        width: "92px",
        numeric: true,
        sortable: true,
        sortValue: (row) => row.attempts,
        defaultSortDirection: "desc",
        hideBelow: "lg",
        mobile: "hidden",
        cell: (row) => row.attempts,
      },
      {
        id: "updated",
        header: "Updated",
        width: "112px",
        sortable: true,
        sortValue: (row) => Date.parse(row.updatedAt),
        defaultSortDirection: "desc",
        hideBelow: "md",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.updatedAt} withTime className="whitespace-normal" />,
      },
      {
        id: "created",
        header: "Created",
        width: "112px",
        sortable: true,
        sortValue: (row) => Date.parse(row.createdAt),
        defaultSortDirection: "desc",
        hideBelow: "xl",
        mobile: "hidden",
        truncate: false,
        cell: (row) => <StaffDate value={row.createdAt} withTime className="whitespace-normal" />,
      },
      {
        id: "tried",
        header: "Tried",
        headerHidden: true,
        phoneOnly: true,
        mobile: "meta",
        cell: (row) => <MetaLine row={row} />,
      },
      {
        id: "action",
        header: "Action",
        headerHidden: true,
        width: actionWidth,
        truncate: false,
        mobile: "actions",
        cell: (row) => (
          <RowAction
            row={row}
            canAct={canAct}
            onTryAgain={askTryAgain}
            onRelease={askRelease}
            onBookToday={askBookToday}
          />
        ),
      },
    ],
    [tab, canAct, actionWidth, askTryAgain, askRelease, askBookToday],
  );

  const copy = ACCOUNTING_EMPTY_COPY[tab];

  const submit = () => {
    if (!confirming) return;
    const { row, key, action } = confirming;
    setFailure(null);
    startTransition(async () => {
      const input = { documentId: row.id, idempotencyKey: key };
      const { result, done, verb } = await send(actions, action, row, input);
      if (result.ok) {
        setConfirming(null);
        notify.success(done);
        refresh();
        return;
      }
      if (stepUp.handle(result, verb)) return;
      setFailure(result.error);
    });
  };

  const dialogRow = confirming?.row ?? null;
  const action = confirming?.action ?? "try_again";
  const bookingCopy = dialogRow && action === "book_today" ? bookTodayCopy(dialogRow) : null;
  const dialogCopy = dialogRow
    ? (bookingCopy ??
      (action === "release"
        ? releaseCopy(dialogRow, dialogRow.productLabel)
        : tryAgainCopy(dialogRow)))
    : null;
  const lockedConfirm = action === "try_again" && Boolean(dialogRow?.lockedPeriod);
  const locked = rows.filter((row) => row.lockedPeriod).length;
  const partFunded = props.partFunded ?? [];
  const unattributed = props.unattributed ?? [];
  const hasNotice =
    locked > 0 ||
    props.rehearsal ||
    props.unreadable > 0 ||
    props.referenceError !== null ||
    partFunded.length > 0 ||
    unattributed.length > 0 ||
    Boolean(props.booksConnection);
  const notices = (
    <>
      {props.booksConnection}
      {props.referenceError ? (
        <Notice tone="warning" title="That is not a lax reference">
          {props.referenceError}
        </Notice>
      ) : null}
      {locked > 0 ? (
        <Notice tone="warning" title={lockedPeriodTitle(locked)}>
          {ACCOUNTING_LOCKED_PERIOD_TEXT}
        </Notice>
      ) : null}
      {props.rehearsal ? (
        <Notice tone="info" title="Rehearsal only">
          {ACCOUNTING_REHEARSAL_NOTICE}
        </Notice>
      ) : null}
      {partFunded.length > 0 ? <PartFundedNotice transfers={partFunded} /> : null}
      {unattributed.length > 0 ? <UnattributedRefundsNotice refunds={unattributed} /> : null}
      {props.unreadable > 0 ? (
        <Notice tone="warning" title="Some documents could not be read">
          {props.unreadable === 1
            ? "One stored document could not be read and is not listed. Ask engineering to look at it."
            : `${props.unreadable} stored documents could not be read and are not listed. Ask engineering to look at them.`}
        </Notice>
      ) : null}
    </>
  );

  return (
    <>
      <ListPage<AccountingStaffRow>
        title="Accounting"
        description={<SourceLine lastSent={props.lastSent} companyName={props.companyName} />}
        Link={ListLink}
        listKey={props.listKey}
        access={canAct ? "full" : "read-only"}
        notice={hasNotice ? notices : undefined}
        views={
          <DataViews
            views={accountingTabs(href, search, props.counts, props.issuedToday)}
            activeId={tab}
            Link={ListLink}
          />
        }
        search={
          <TableSearch
            value={props.reference}
            label="Search by lax reference"
            placeholder="Search by lax reference"
            fullWidth
            onSearch={(q) => navigate(href(search, { reference: q || null }))}
          />
        }
        loading={pending}
        filtered={props.filtered}
        error={
          props.loadError
            ? {
                title: "Accounting documents couldn't be loaded",
                description: props.loadError,
                onRetry: () => navigate(href(search, {})),
              }
            : null
        }
        empty={{ title: copy.title, description: copy.description }}
        noResults={{ noun: "documents" }}
        table={{
          label: "Accounting documents",
          columns,
          data: rows,
          getRowId: (row) => row.id,
          onRowOpen: (row) => setDetails(row),
          activeRowId: details?.id ?? null,
          // The first cell carries a second line, which needs 44px rows.
          defaultDensity: "comfortable",
          defaultHiddenColumns: ["created"],
          rowActions: {
            label: (row) => `Actions for ${row.documentType.toLowerCase()} ${row.reference}`,
            actions: (row) =>
              rowMenuActions(row, {
                canAct,
                notify,
                onTryAgain: askTryAgain,
                onRelease: askRelease,
                onBookToday: askBookToday,
              }),
          },
        }}
        pageSize={{
          value: props.pageSize,
          onChange: (size) => navigate(href(search, { limit: size })),
        }}
        pagination={props.pagination}
      />
      <AccountingDetailsSheet
        row={details}
        canAct={canAct}
        onClose={() => setDetails(null)}
        onTryAgain={(row) => {
          setDetails(null);
          askTryAgain(row);
        }}
        onRelease={(row) => {
          setDetails(null);
          askRelease(row);
        }}
        onBookToday={(row) => {
          setDetails(null);
          askBookToday(row);
        }}
      />
      <ConfirmActionDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirming(null);
        }}
        title={dialogCopy?.title ?? ""}
        description={dialogCopy?.description ?? ""}
        confirmLabel={dialogCopy?.confirmLabel ?? "Try again"}
        loading={busy}
        confirmDisabled={lockedConfirm && !acknowledged}
        onConfirm={submit}
      >
        {bookingCopy ? <KeyValueList items={bookingCopy.dates} /> : null}
        {lockedConfirm ? (
          <ChoiceRow
            htmlFor={acknowledgeId}
            label={ACCOUNTING_LOCKED_PERIOD_ACKNOWLEDGEMENT}
            control={
              <StaffCheckbox
                id={acknowledgeId}
                checked={acknowledged}
                onCheckedChange={(next) => setAcknowledged(next === true)}
              />
            }
          />
        ) : null}
        {failure ? (
          <Notice tone="danger" alert title={FAILURE_TITLE[action]}>
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );
}

const FAILURE_TITLE: Readonly<Record<RowActionKind, string>> = {
  try_again: "The document was not sent again",
  release: "The document was not released",
  book_today: "The document was not booked on today's date",
};

/**
 * Runs one confirmed action, with what to say when it is done and what a stale sign-in was
 * stopping. The toast is read only when the result is ok.
 */
async function send(
  actions: AccountingQueueActions,
  action: RowActionKind,
  row: AccountingStaffRow,
  input: AccountingActionInput,
): Promise<{
  result: AccountingActionResult<unknown>;
  done: string;
  verb: string;
}> {
  if (action === "release") {
    const result = await actions.release(input);
    const already = result.ok && result.data?.outcome === "already_queued";
    return {
      result,
      done: releaseToast(already ? "already_queued" : "released", row.reference),
      verb: "release this document",
    };
  }
  if (action === "book_today" && row.bookToday) {
    const result = await actions.bookToday({ ...input, date: row.bookToday.toKey });
    const already = result.ok && result.data?.outcome === "already_queued";
    return {
      result,
      done: bookTodayToast(
        already ? "already_queued" : "requeued",
        row.reference,
        row.bookToday.to,
      ),
      verb: "book this document on today's date",
    };
  }
  const result = await actions.tryAgain(input);
  const already = result.ok && result.data?.outcome === "already_queued";
  return {
    result,
    done: tryAgainToast(already ? "already_queued" : "requeued", row.reference),
    verb: "resend this document",
  };
}

/**
 * The one line under the title: the source, the company when the screen is for one, and when it
 * last reached Books, or the rehearsal note.
 */
function SourceLine({
  lastSent,
  companyName,
}: {
  lastSent: AccountingLastSent | null;
  companyName: string | undefined;
}) {
  if (!lastSent) {
    return <>{companyName ? `Zoho Books · ${companyName}` : ACCOUNTING_DESCRIPTION}</>;
  }
  const company = companyName ? ` · ${companyName}` : "";
  if (lastSent.rehearsal) {
    return (
      <>
        Rehearsal only{company} · last rehearsed <RelativeTime value={lastSent.at} />
      </>
    );
  }
  return (
    <>
      Zoho Books{company} · last sent <RelativeTime value={lastSent.at} />
    </>
  );
}
