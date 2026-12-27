"use client";

import { TooltipProvider } from "@auction/ui/lax/tooltip-primitives";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import * as React from "react";
import { Skeleton } from "../display/states.js";
import { STAFF_TRUNCATION_TOOLTIP_DELAY_MS, TruncatedText } from "../display/truncated-text.js";
import { cn } from "../lib/cn.js";
import { StaffButton } from "../primitives/button.js";
import { StaffCheckbox } from "../primitives/choice.js";
import { useStaffShortcut } from "../shell/shortcuts.js";
import { BulkActionBar, TableSelectionProvider } from "./bulk-action-bar.js";
import { EmptyValue, isEmptyCellValue } from "./cells.js";
import { rememberListReturn, takeListReturn } from "./list-return.js";
import { findRowLink, isRowLink, openInNewTab, selectingTextIn, wantsNewTab } from "./row-link.js";
import { sortRows } from "./sort-rows.js";
import type {
  BulkSelectionScope,
  DataColumn,
  SelectAllMatching,
  SortState,
  TableDensity,
} from "./types.js";

export type DataTableProps<T> = {
  /** Accessible name, e.g. "Orders". */
  label: string;
  columns: readonly DataColumn<T>[];
  data: readonly T[];
  getRowId: (row: T) => string;
  /** Enter, or a click on the row outside its links and buttons, opens the row (e.g. a panel). */
  onRowOpen?: (row: T) => void;
  /**
   * The row is a link to its record. The title cell must render a real `<a>` to the same href
   * (`PrimaryCell` with `href`, or any anchor marked `data-staff-row-link`): a click anywhere on
   * the row follows it, Enter opens it, Cmd- or Ctrl-click, middle-click and Cmd+Enter open it in
   * a new tab, and right-click on the title offers the browser's Copy link. Shift-click still
   * selects a range. Back to the list restores the scroll and marks the row that was opened.
   *
   * With `onRowOpen` too (a work queue), a plain click and Enter open the panel instead, and the
   * new-tab gestures still open this href, so a new tab never shows the list again.
   */
  rowHref?: (row: T) => string;
  /**
   * Client-side navigation (e.g. `router.push`), for a row whose title link cannot be found.
   * Normally the row clicks its own title link, so the app's `Link` does the navigating.
   */
  navigate?: (href: string) => void;
  /** The row shown in an open panel, marked so it is easy to find again. */
  activeRowId?: string | null;
  density?: TableDensity;
  /**
   * The list's order when nothing else is chosen, e.g. newest first. A list always shows one
   * sorted column; clicking it toggles the direction and never clears the sort.
   */
  defaultSort?: SortState;
  /** Controlled sort, for lists sorted by the server. */
  sort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  /** Selection: pass both to enable checkboxes and the bulk-action bar. */
  selectedIds?: ReadonlySet<string>;
  onSelectedIdsChange?: (ids: Set<string>) => void;
  /**
   * Which rows may be selected, when selection is on. A row this returns false for shows no
   * checkbox and is left out of "select all" and the bulk actions, for rows nothing can be done to.
   */
  isRowSelectable?: (row: T) => boolean;
  /**
   * Offers "Select all N matching" once every row on the page is selected, for lists with more
   * matching rows than one page shows.
   */
  selectAllMatching?: SelectAllMatching;
  /** Actions for the selected rows, shown in the bulk-action bar. */
  bulkActions?: (selected: T[], scope: BulkSelectionScope) => React.ReactNode;
  bulkNoun?: { one: string; other: string };
  /**
   * Keeps the column headers in view under the top bar while the page scrolls (default). When
   * the columns are wider than the card, the table scrolls sideways instead and the header
   * scrolls with the page.
   */
  stickyHeader?: boolean;
  /**
   * Keeps the identifying column in view while a wide table scrolls sideways (tablets, MOB-3).
   * `ListPage` turns it on unless a list opts out; a table elsewhere keeps it off by default.
   */
  stickyFirstColumn?: boolean;
  /** First load: skeleton rows of the final height, so nothing shifts when data arrives. */
  loading?: boolean;
  /** Replaces the rows when loading failed: an ErrorState with a retry. */
  error?: React.ReactNode;
  /** Shown when there are no rows: EmptyState, or NoResultsState when filtered. */
  empty?: React.ReactNode;
  /** Search, filters and views, inside the card above the table. */
  toolbar?: React.ReactNode;
  /**
   * Keeps the toolbar in view under the top bar while the page scrolls, with the column headers
   * sticking under it (default, from 768px).
   */
  stickyToolbar?: boolean;
  /** Pagination, inside the card below the table. */
  footer?: React.ReactNode;
  /**
   * The table sits inside a `Section` (a record's related rows) and the section is the card:
   * the table draws no border or rounded corners of its own.
   */
  embedded?: boolean;
  className?: string;
};

const INTERACTIVE = "a,button,input,select,textarea,label,[role=checkbox],[role=menuitem]";
const SELECT_CELL = "[data-staff-select-cell]";
const COUNT = new Intl.NumberFormat("en-GB");
/** How long the row you came back to stays marked (the CSS fade matches it). */
const RETURNED_HIGHLIGHT_MS = 2000;

const hideBelowClass = {
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

/**
 * A stacked row's text: the title with its badge, then the detail and meta lines. A row with a
 * picture puts it in a left column of its own, like the checkbox, so the text sits beside it.
 */
function StackedBody({
  lead,
  children,
}: {
  lead: React.ReactNode;
  children: React.ReactNode;
}) {
  const text = <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>;
  if (isEmptyCellValue(lead)) return text;
  return (
    <div className="flex min-w-0 flex-1 gap-3">
      <span className="shrink-0 self-start">{lead}</span>
      {text}
    </div>
  );
}

function ariaSort(column: { id: string }, sort: SortState | null) {
  if (!sort || sort.columnId !== column.id) return "none" as const;
  return sort.direction === "asc" ? ("ascending" as const) : ("descending" as const);
}

function pixels(value: string | undefined): number {
  const match = value ? /^(\d+(?:\.\d+)?)px$/.exec(value.trim()) : null;
  return match ? Number(match[1]) : 0;
}

/**
 * The table's least width at each table breakpoint, when a column sets `minWidth`: the px widths
 * of the columns showing there plus the flexible column's minimum. Null when none sets one.
 */
export function tableMinWidths<T>(
  columns: readonly DataColumn<T>[],
  selectable: boolean,
): { md: number; lg: number; xl: number } | null {
  if (!columns.some((column) => column.minWidth)) return null;
  const widthOf = (column: DataColumn<T>) => pixels(column.width) || pixels(column.minWidth);
  const sum = (shows: (column: DataColumn<T>) => boolean) =>
    (selectable ? 44 : 0) +
    columns.filter(shows).reduce((total, column) => total + widthOf(column), 0);
  return {
    md: sum((column) => !column.hideBelow || column.hideBelow === "md"),
    lg: sum((column) => column.hideBelow !== "xl"),
    xl: sum(() => true),
  };
}

function truncationOf<T>(column: DataColumn<T>) {
  return column.truncate ?? (column.numeric ? false : "end");
}

/** The element's height, kept current; 0 when off or not measurable. */
function useElementHeight(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const [height, setHeight] = React.useState(0);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!on || !element) {
      setHeight(0);
      return;
    }
    const measure = () => setHeight(Math.round(element.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, on]);
  return height;
}

/** True when the table is wider than its card and has to scroll sideways. */
function useHorizontalOverflow(
  wrapper: React.RefObject<HTMLDivElement | null>,
  table: React.RefObject<HTMLTableElement | null>,
) {
  const [overflowing, setOverflowing] = React.useState(false);
  React.useLayoutEffect(() => {
    const box = wrapper.current;
    const inner = table.current;
    if (!box || !inner) return;
    const measure = () => setOverflowing(inner.scrollWidth > box.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [wrapper, table]);
  return overflowing;
}

/**
 * The staff data table. Typed columns, sorting, selection with a bulk-action bar, row focus and
 * keyboard navigation (arrows or J and K move, Enter opens, Space or X selects, Shift extends the
 * selection, Escape clears), a sticky header, and loading, empty and error states that keep the
 * card's geometry. Below 768px rows become a stacked list.
 */
export function DataTable<T>({
  label,
  columns,
  data,
  getRowId,
  onRowOpen,
  rowHref,
  navigate,
  activeRowId = null,
  density = "comfortable",
  defaultSort,
  sort: controlledSort,
  onSortChange,
  selectedIds,
  onSelectedIdsChange,
  isRowSelectable,
  selectAllMatching,
  bulkActions,
  bulkNoun,
  stickyHeader = true,
  stickyFirstColumn = false,
  loading = false,
  error,
  empty,
  toolbar,
  stickyToolbar = true,
  footer,
  embedded = false,
  className,
}: DataTableProps<T>) {
  const [localSort, setLocalSort] = React.useState<SortState | null>(defaultSort ?? null);
  const sort = onSortChange ? (controlledSort ?? defaultSort ?? null) : localSort;
  const selectable = Boolean(selectedIds && onSelectedIdsChange);
  const openable = Boolean(onRowOpen || rowHref);
  const interactiveRows = openable || selectable;
  const [focusIndex, setFocusIndex] = React.useState(0);
  const rowRefs = React.useRef<Array<HTMLTableRowElement | null>>([]);
  const anchorIndex = React.useRef<number | null>(null);
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const tableRef = React.useRef<HTMLTableElement>(null);
  const overflowing = useHorizontalOverflow(wrapperRef, tableRef);
  const headerSticks = stickyHeader && !overflowing;
  const toolbarRef = React.useRef<HTMLDivElement>(null);
  const toolbarHeight = useElementHeight(toolbarRef, Boolean(toolbar && stickyToolbar));
  // The page's scroll padding reads it too, so a row moved to by keyboard stops below the toolbar.
  React.useEffect(() => {
    if (toolbarHeight === 0) return;
    const root = document.documentElement;
    root.style.setProperty("--staff-table-toolbar-height", `${toolbarHeight}px`);
    return () => {
      root.style.removeProperty("--staff-table-toolbar-height");
    };
  }, [toolbarHeight]);
  const firstColumnSticks = stickyFirstColumn && overflowing;

  // Controlled sort: the app (or the server) has already put the rows in order.
  const rows = React.useMemo(
    () => (onSortChange ? data : sortRows(data, columns, sort)),
    [data, columns, sort, onSortChange],
  );

  const ids = React.useMemo(() => rows.map(getRowId), [rows, getRowId]);
  const rowSelectable = React.useCallback(
    (row: T) => (isRowSelectable ? isRowSelectable(row) : true),
    [isRowSelectable],
  );
  // Only rows something can be done to carry a checkbox and count toward "select all".
  const selectableIds = React.useMemo(
    () => (selectable ? rows.filter(rowSelectable).map(getRowId) : []),
    [selectable, rows, rowSelectable, getRowId],
  );
  const allMatching = selectable && Boolean(selectAllMatching?.active);
  const isSelected = (id: string) => allMatching || Boolean(selectedIds?.has(id));
  const pageSelectedCount = selectable ? selectableIds.filter(isSelected).length : 0;
  const allSelected = pageSelectedCount > 0 && pageSelectedCount === selectableIds.length;
  const someSelected = pageSelectedCount > 0 && !allSelected;
  const selectedCount = allMatching ? (selectAllMatching?.total ?? 0) : pageSelectedCount;

  const toggleSort = (column: DataColumn<T>) => {
    const next: SortState =
      sort?.columnId === column.id
        ? { columnId: column.id, direction: sort.direction === "asc" ? "desc" : "asc" }
        : { columnId: column.id, direction: column.defaultSortDirection ?? "asc" };
    if (onSortChange) onSortChange(next);
    else setLocalSort(next);
  };

  const setSelected = (next: Set<string>) => {
    if (allMatching) selectAllMatching?.onActiveChange(false);
    onSelectedIdsChange?.(next);
  };
  const clearSelection = () => {
    anchorIndex.current = null;
    setSelected(new Set());
  };

  /** Toggles one row, or with `extend` sets every row from the last one toggled to this one. */
  const toggleRow = (index: number, extend = false) => {
    const id = ids[index];
    const row = rows[index];
    if (id === undefined || row === undefined || !rowSelectable(row)) return;
    const current = new Set(allMatching ? selectableIds : selectedIds);
    const on = !current.has(id);
    const from = extend && anchorIndex.current !== null ? anchorIndex.current : index;
    const [start, end] = from < index ? [from, index] : [index, from];
    for (let i = start; i <= end; i += 1) {
      const rowId = ids[i];
      const spanned = rows[i];
      // A range never selects a row that cannot be acted on, even when dragged across one.
      if (rowId === undefined || spanned === undefined || !rowSelectable(spanned)) continue;
      if (on) current.add(rowId);
      else current.delete(rowId);
    }
    if (!extend) anchorIndex.current = index;
    setSelected(current);
  };

  const toggleAll = () => {
    anchorIndex.current = null;
    setSelected(allSelected ? new Set() : new Set(selectableIds));
  };

  const focusRow = (index: number) => {
    const clamped = Math.max(0, Math.min(rows.length - 1, index));
    setFocusIndex(clamped);
    const row = rowRefs.current[clamped];
    row?.focus();
    // Respects the page's scroll padding, so the row stops clear of the header and bulk bar.
    row?.scrollIntoView?.({ block: "nearest" });
  };

  // J and K from anywhere on the page land on the table's current row; once a row has focus the
  // row's own keys move on from there. Only in the table layout, where rows take focus.
  const enterRows = () => {
    if (!wrapperRef.current || wrapperRef.current.offsetParent === null) return;
    const focused = rowRefs.current.findIndex((row) => row === document.activeElement);
    focusRow(focused >= 0 ? focused : focusIndex);
  };
  const keyboardRows = interactiveRows && rows.length > 0 && !loading;
  useStaffShortcut(
    keyboardRows
      ? {
          id: "staff:list-next-row",
          keys: "j",
          label: "Next row",
          group: "Lists",
          handler: enterRows,
        }
      : null,
  );
  useStaffShortcut(
    keyboardRows
      ? {
          id: "staff:list-previous-row",
          keys: "k",
          label: "Previous row",
          group: "Lists",
          handler: enterRows,
        }
      : null,
  );
  useStaffShortcut(
    keyboardRows && openable
      ? {
          id: "staff:list-open-row",
          keys: "enter",
          label: "Open the focused row",
          group: "Lists",
          passive: true,
          handler: () => {},
        }
      : null,
  );
  useStaffShortcut(
    keyboardRows && rowHref
      ? {
          id: "staff:list-open-row-new-tab",
          keys: "mod+enter",
          label: "Open the focused row in a new tab",
          group: "Lists",
          passive: true,
          handler: () => {},
        }
      : null,
  );
  useStaffShortcut(
    keyboardRows && onRowOpen
      ? {
          id: "staff:list-close-panel",
          keys: "escape",
          label: "Close the open panel or menu",
          group: "Lists",
          passive: true,
          handler: () => {},
        }
      : null,
  );

  /** Follows the row's link: its own title link when it has one, so the app's router navigates. */
  const followRow = (container: Element, id: string, href: string) => {
    const link = findRowLink(container, href);
    if (link) {
      // The link's own click (below) remembers the row for Back.
      link.click();
      return;
    }
    rememberListReturn(id);
    if (navigate) navigate(href);
    else window.location.assign(href);
  };

  /** Opens the row: the panel for a work queue, else the record page. */
  const openRow = (container: Element, row: T) => {
    if (onRowOpen) {
      onRowOpen(row);
      return;
    }
    const href = rowHref?.(row);
    if (href) followRow(container, getRowId(row), href);
  };

  const onRowKeyDown = (event: React.KeyboardEvent<HTMLTableRowElement>, index: number, row: T) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && rowHref) {
      event.preventDefault();
      openInNewTab(rowHref(row));
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    switch (event.key) {
      case "ArrowDown":
      case "j":
        event.preventDefault();
        focusRow(index + 1);
        break;
      case "ArrowUp":
      case "k":
        event.preventDefault();
        focusRow(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusRow(0);
        break;
      case "End":
        event.preventDefault();
        focusRow(rows.length - 1);
        break;
      case "Enter":
        if (openable) {
          event.preventDefault();
          openRow(event.currentTarget, row);
        }
        break;
      case " ":
      case "x":
      case "X":
        if (selectable) {
          event.preventDefault();
          toggleRow(index, event.shiftKey);
        }
        break;
      case "Escape":
        if (selectable && selectedCount > 0) {
          event.preventDefault();
          clearSelection();
        }
        break;
    }
  };

  const onRowClick = (event: React.MouseEvent<HTMLElement>, index: number, row: T) => {
    const target = event.target as HTMLElement;
    if (target.closest(SELECT_CELL)) return;
    const href = rowHref?.(row);
    if (!href) {
      if (target.closest(INTERACTIVE)) return;
      setFocusIndex(index);
      onRowOpen?.(row);
      return;
    }
    const link = target.closest("a");
    if (link && isRowLink(link, href)) {
      onRowLinkClick(event, index, row);
      return;
    }
    if (target.closest(INTERACTIVE) || selectingTextIn(event.currentTarget)) return;
    setFocusIndex(index);
    if (wantsNewTab(event)) {
      openInNewTab(href);
    } else if (event.shiftKey) {
      if (selectable) toggleRow(index, true);
      else openInNewTab(href);
    } else {
      openRow(event.currentTarget, row);
    }
  };

  /** What a click on the row's own title link does instead of navigating, if anything. */
  const rowLinkTakeover = (event: React.MouseEvent): "select" | "panel" | null => {
    if (event.shiftKey && selectable) return "select";
    if (onRowOpen && !wantsNewTab(event) && !event.shiftKey && !event.altKey) return "panel";
    return null;
  };

  /**
   * Runs before the title link's own handler (a router's `Link` navigates in it), so a queue's
   * plain click opens the panel and Shift-click selects, without the link navigating first.
   */
  const onRowClickCapture = (event: React.MouseEvent<HTMLElement>, row: T) => {
    const href = rowHref?.(row);
    const link = (event.target as HTMLElement).closest("a");
    if (!href || !link || !isRowLink(link, href)) return;
    if (rowLinkTakeover(event)) event.preventDefault();
  };

  /** A click on the row's own title link: the browser's gestures stay the browser's. */
  const onRowLinkClick = (event: React.MouseEvent, index: number, row: T) => {
    const takeover = rowLinkTakeover(event);
    if (takeover === "select") {
      setFocusIndex(index);
      toggleRow(index, true);
      return;
    }
    if (takeover === "panel") {
      setFocusIndex(index);
      onRowOpen?.(row);
      return;
    }
    // New tab, new window, download: the browser opens the record; the list stays as it is.
    // (A router's Link has already prevented the default of a plain click; that is still a visit.)
    if (wantsNewTab(event) || event.shiftKey || event.altKey) return;
    setFocusIndex(index);
    rememberListReturn(getRowId(row));
  };

  /** The middle button on the row (outside its links, which the browser handles) opens a tab. */
  const onRowAuxClick = (event: React.MouseEvent<HTMLElement>, row: T) => {
    const target = event.target as HTMLElement;
    if (!rowHref || event.button !== 1 || target.closest(INTERACTIVE)) return;
    event.preventDefault();
    openInNewTab(rowHref(row));
  };

  const onRowMouseDown = (event: React.MouseEvent<HTMLElement>) => {
    if (!rowHref || (event.target as HTMLElement).closest(INTERACTIVE)) return;
    // Middle button: no autoscroll cursor. Shift: no text selected between the two rows.
    if (event.button === 1 || (event.shiftKey && selectable)) event.preventDefault();
  };

  const rowLinkHandlers = (row: T) =>
    rowHref
      ? {
          onClickCapture: (event: React.MouseEvent<HTMLElement>) => onRowClickCapture(event, row),
          onAuxClick: (event: React.MouseEvent<HTMLElement>) => onRowAuxClick(event, row),
          onMouseDown: onRowMouseDown,
        }
      : {};

  // Back to this list: the scroll comes back and the row that was opened is focused and marked.
  const cardRefs = React.useRef<Array<HTMLLIElement | null>>([]);
  const [returnedId, setReturnedId] = React.useState<string | null>(null);
  const returnChecked = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!rowHref || returnChecked.current || loading) return;
    returnChecked.current = true;
    const entry = takeListReturn();
    if (!entry) return;
    // Instant: the page may scroll smoothly, and the list should simply be where it was.
    const restoreScroll = () =>
      window.scrollTo({ top: entry.scrollY, left: window.scrollX, behavior: "instant" });
    restoreScroll();
    // The router may settle its own scroll after the first paint; ours wins.
    const frame = window.requestAnimationFrame?.(restoreScroll);
    const index = ids.indexOf(entry.rowId);
    if (index >= 0) {
      setFocusIndex(index);
      setReturnedId(entry.rowId);
      const tableShown = wrapperRef.current !== null && wrapperRef.current.offsetParent !== null;
      const target = tableShown
        ? rowRefs.current[index]
        : cardRefs.current[index]?.querySelector<HTMLElement>("a[href]");
      target?.focus({ preventScroll: true });
    }
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame?.(frame);
    };
  }, [rowHref, loading, ids]);
  React.useEffect(() => {
    if (!returnedId) return;
    const timer = window.setTimeout(() => setReturnedId(null), RETURNED_HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [returnedId]);

  /** The whole selection cell is the hit target: a near miss selects, it never opens the row. */
  const selectCellProps = (index: number) => ({
    "data-staff-select-cell": "",
    onClick: (event: React.MouseEvent) => {
      event.stopPropagation();
      setFocusIndex(index);
      toggleRow(index, event.shiftKey);
    },
    // Shift+click would otherwise select the text between the two rows.
    onMouseDown: (event: React.MouseEvent) => {
      if (event.shiftKey) event.preventDefault();
    },
  });

  // The checkbox only shows the state; its cell handles the click (a pointer click, or Space on
  // the focused checkbox, which the browser turns into a click), so one press toggles once.
  const passClickToCell = (event: React.MouseEvent) => event.preventDefault();

  const rowHeight = density === "compact" ? "h-9" : "h-11";
  const showSkeleton = loading && rows.length === 0;
  const showEmpty = !loading && !error && rows.length === 0;
  const selectedRows = selectable ? rows.filter((row) => isSelected(getRowId(row))) : [];
  // Phone-only columns (a gathered meta line) have no place in the table layout.
  const tableColumns = columns.filter((c) => !c.phoneOnly);
  const minWidths = tableMinWidths(tableColumns, Boolean(selectable));
  const titleColumn = columns.find((c) => c.mobile === "title") ?? columns[0];
  const badgeColumns = columns.filter((c) => c.mobile === "badge");
  const detailColumns = columns.filter((c) => c.mobile === "detail");
  const metaColumns = columns.filter((c) => c.mobile === "meta");
  const actionColumns = columns.filter((c) => c.mobile === "actions");
  const noun = bulkNoun ?? { one: "row", other: "rows" };
  const canSelectMatching =
    selectAllMatching && !allMatching && allSelected && selectAllMatching.total > rows.length;

  // Under the top bar, and under the toolbar when that sticks too.
  const stickyHeadCell = headerSticks
    ? "sticky top-[calc(var(--staff-sticky-top,0px)+var(--staff-table-toolbar-height,0px))] z-10 bg-staff-surface shadow-[inset_0_-1px_0_var(--color-staff-line)]"
    : "";
  // Sticky cells need an opaque fill; they inherit the row's hover and selected overlays, and
  // repaint the row's focus ring and active ink bar, which the fill covers (`staff-sticky-cell`).
  const stickyEdge = "shadow-[inset_-1px_0_0_var(--color-staff-line)]";
  type StickyCell = { className?: string; "data-staff-sticky"?: "lead" | "edge" | "lead edge" };
  const stickySelectCell: StickyCell = firstColumnSticks
    ? { className: "staff-sticky-cell left-0", "data-staff-sticky": "lead" }
    : {};
  const stickyFirstCell: StickyCell = firstColumnSticks
    ? selectable
      ? { className: "staff-sticky-cell left-11", "data-staff-sticky": "edge" }
      : { className: "staff-sticky-cell left-0", "data-staff-sticky": "lead edge" }
    : {};

  let scopeAction: React.ReactNode = null;
  if (selectAllMatching && allMatching) {
    scopeAction = (
      <StaffButton
        variant="ghost"
        size="sm"
        onClick={() => selectAllMatching.onActiveChange(false)}
        className="text-staff-muted"
      >
        Select this page only
      </StaffButton>
    );
  } else if (canSelectMatching) {
    scopeAction = (
      <StaffButton
        variant="ghost"
        size="sm"
        onClick={() => selectAllMatching.onActiveChange(true)}
        className="underline-offset-2 hover:underline"
      >
        Select all {COUNT.format(selectAllMatching.total)} matching
      </StaffButton>
    );
  } else if (!allSelected) {
    // The header checkbox is not shown in the stacked list, so the bar offers it there.
    scopeAction = (
      <StaffButton variant="ghost" size="sm" onClick={toggleAll} className="md:hidden">
        Select all
      </StaffButton>
    );
  }

  return (
    <TableSelectionProvider value={selectable && selectedCount > 0}>
      <TooltipProvider delayDuration={STAFF_TRUNCATION_TOOLTIP_DELAY_MS}>
        <div className={cn("relative", className)}>
          {/* Clips the rounded corners without becoming a scroll container, so headers can stick. */}
          <div
            className={cn(
              "overflow-clip bg-staff-surface",
              !embedded && "rounded-staff-lg border border-staff-line",
            )}
          >
            {toolbar ? (
              <div
                ref={toolbarRef}
                {...(stickyToolbar ? { "data-staff-sticky-toolbar": "" } : {})}
                className={cn(
                  "border-b border-staff-line bg-staff-surface",
                  stickyToolbar && "md:sticky md:top-[var(--staff-sticky-top,0px)] md:z-20",
                )}
              >
                {toolbar}
              </div>
            ) : null}

            {error ? (
              error
            ) : showEmpty ? (
              empty
            ) : (
              <>
                {/* Table layout, from 768px. */}
                <div
                  ref={wrapperRef}
                  {...(headerSticks ? { "data-staff-sticky-header": "" } : {})}
                  className={cn(
                    "hidden md:block",
                    overflowing ? "overflow-x-auto" : "overflow-x-clip",
                  )}
                >
                  <table
                    ref={tableRef}
                    aria-label={label}
                    {...(interactiveRows ? { role: "grid" } : {})}
                    {...(selectable ? { "aria-multiselectable": true } : {})}
                    aria-busy={loading || undefined}
                    aria-rowcount={rows.length + 1}
                    {...(minWidths
                      ? {
                          style: {
                            "--staff-table-min-md": `${minWidths.md}px`,
                            "--staff-table-min-lg": `${minWidths.lg}px`,
                            "--staff-table-min-xl": `${minWidths.xl}px`,
                          } as React.CSSProperties,
                        }
                      : {})}
                    className={cn(
                      "w-full table-fixed border-collapse text-staff-sm",
                      minWidths &&
                        "md:min-w-(--staff-table-min-md) lg:min-w-(--staff-table-min-lg) xl:min-w-(--staff-table-min-xl)",
                    )}
                  >
                    <thead>
                      <tr className={cn("h-9", !headerSticks && "border-b border-staff-line")}>
                        {selectable ? (
                          // biome-ignore lint/a11y/useKeyWithClickEvents: the checkbox inside is the keyboard route; the cell only widens the pointer target
                          <th
                            scope="col"
                            style={{ width: "44px" }}
                            data-staff-select-cell=""
                            onClick={() => {
                              if (rows.length > 0) toggleAll();
                            }}
                            className={cn(
                              "cursor-pointer pl-4 text-left [&>button]:flex",
                              stickyHeadCell,
                              firstColumnSticks && "sticky left-0 z-20 bg-staff-surface",
                            )}
                          >
                            <StaffCheckbox
                              aria-label={
                                allSelected ? "Clear selection" : "Select all rows on this page"
                              }
                              checked={allSelected ? true : someSelected ? "indeterminate" : false}
                              disabled={rows.length === 0}
                              onClick={passClickToCell}
                            />
                          </th>
                        ) : null}
                        {tableColumns.map((column, index) => (
                          <th
                            key={column.id}
                            scope="col"
                            aria-sort={column.sortable ? ariaSort(column, sort) : undefined}
                            {...(column.width ? { style: { width: column.width } } : {})}
                            className={cn(
                              "px-3 text-staff-xs font-medium whitespace-nowrap text-staff-muted",
                              column.numeric ? "text-right" : "text-left",
                              index === 0 && !selectable && "pl-4",
                              index === tableColumns.length - 1 && "pr-4",
                              column.hideBelow && hideBelowClass[column.hideBelow],
                              stickyHeadCell,
                              index === 0 &&
                                firstColumnSticks &&
                                cn(
                                  "sticky z-20 bg-staff-surface",
                                  selectable ? "left-11" : "left-0",
                                  stickyEdge,
                                ),
                            )}
                          >
                            {column.headerHidden ? (
                              <span className="sr-only">{column.header}</span>
                            ) : column.sortable ? (
                              <button
                                type="button"
                                onClick={() => toggleSort(column)}
                                className={cn(
                                  "staff-focus group/sort -mx-1.5 inline-flex h-control-xs items-center gap-1 rounded-staff-xs px-1.5 transition-colors hover:bg-staff-hover hover:text-staff-fg",
                                  column.numeric && "flex-row-reverse",
                                  sort?.columnId === column.id && "text-staff-fg",
                                )}
                              >
                                {column.header}
                                {sort?.columnId === column.id ? (
                                  sort.direction === "asc" ? (
                                    <ArrowUp aria-hidden className="size-3.5" />
                                  ) : (
                                    <ArrowDown aria-hidden className="size-3.5" />
                                  )
                                ) : (
                                  <ChevronsUpDown
                                    aria-hidden
                                    className="size-3.5 opacity-0 transition-opacity group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"
                                  />
                                )}
                              </button>
                            ) : (
                              column.header
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody
                      className={cn(loading && rows.length > 0 && "opacity-60 transition-opacity")}
                    >
                      {showSkeleton
                        ? Array.from({ length: 8 }, (_, rowIndex) => (
                            <tr
                              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                              key={rowIndex}
                              aria-hidden
                              className={cn(
                                rowHeight,
                                "border-b border-staff-line-subtle last:border-b-0",
                              )}
                            >
                              {selectable ? (
                                <td className="pl-4">
                                  <Skeleton className="size-4" />
                                </td>
                              ) : null}
                              {tableColumns.map((column, index) => (
                                <td
                                  key={column.id}
                                  className={cn(
                                    "px-3",
                                    index === 0 && !selectable && "pl-4",
                                    column.hideBelow && hideBelowClass[column.hideBelow],
                                  )}
                                >
                                  <Skeleton
                                    className={cn(
                                      "h-3",
                                      column.numeric
                                        ? "ml-auto w-14"
                                        : index === 0
                                          ? "w-3/4"
                                          : "w-1/2",
                                    )}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))
                        : rows.map((row, index) => {
                            const id = getRowId(row);
                            const selected = selectable && isSelected(id);
                            const active = activeRowId === id;
                            return (
                              <tr
                                key={id}
                                ref={(element) => {
                                  rowRefs.current[index] = element;
                                }}
                                aria-rowindex={index + 2}
                                {...(selectable ? { "aria-selected": selected } : {})}
                                {...(interactiveRows
                                  ? {
                                      tabIndex: index === focusIndex ? 0 : -1,
                                      onKeyDown: (
                                        event: React.KeyboardEvent<HTMLTableRowElement>,
                                      ) => onRowKeyDown(event, index, row),
                                      onFocus: (event: React.FocusEvent<HTMLTableRowElement>) => {
                                        if (event.target === event.currentTarget) {
                                          setFocusIndex(index);
                                        }
                                      },
                                    }
                                  : {})}
                                onClick={(event) => onRowClick(event, index, row)}
                                {...rowLinkHandlers(row)}
                                data-state={selected ? "selected" : undefined}
                                data-active={active || undefined}
                                data-staff-returned={returnedId === id || undefined}
                                className={cn(
                                  rowHeight,
                                  "staff-focus-inset border-b border-staff-line-subtle transition-colors last:border-b-0",
                                  openable && "cursor-pointer",
                                  "hover:staff-overlay-hover",
                                  selected && "staff-overlay-selected hover:staff-overlay-selected",
                                  active &&
                                    "staff-overlay-selected shadow-[inset_2px_0_0_var(--color-staff-ink)]",
                                )}
                              >
                                {selectable ? (
                                  rowSelectable(row) ? (
                                    <td
                                      {...selectCellProps(index)}
                                      data-staff-sticky={stickySelectCell["data-staff-sticky"]}
                                      className={cn(
                                        "cursor-pointer pl-4 [&>button]:flex",
                                        stickySelectCell.className,
                                      )}
                                    >
                                      <StaffCheckbox
                                        aria-label={`Select row ${index + 1}`}
                                        checked={selected}
                                        onClick={passClickToCell}
                                        tabIndex={-1}
                                      />
                                    </td>
                                  ) : (
                                    // Keeps the column's width so the cells below stay aligned.
                                    <td
                                      aria-hidden
                                      data-staff-sticky={stickySelectCell["data-staff-sticky"]}
                                      className={cn("pl-4", stickySelectCell.className)}
                                    />
                                  )
                                ) : null}
                                {tableColumns.map((column, columnIndex) => {
                                  const truncate = truncationOf(column);
                                  const value = column.cell(row);
                                  const empty = isEmptyCellValue(value);
                                  const content = empty ? <EmptyValue /> : value;
                                  return (
                                    <td
                                      key={column.id}
                                      {...(columnIndex === 0
                                        ? {
                                            "data-staff-sticky":
                                              stickyFirstCell["data-staff-sticky"],
                                          }
                                        : {})}
                                      className={cn(
                                        "px-3 text-staff-fg",
                                        truncate === false && "whitespace-nowrap",
                                        column.numeric && "text-right tabular-nums",
                                        columnIndex === 0 && !selectable && "pl-4",
                                        columnIndex === tableColumns.length - 1 && "pr-4",
                                        column.hideBelow && hideBelowClass[column.hideBelow],
                                        columnIndex === 0 && stickyFirstCell.className,
                                      )}
                                    >
                                      {truncate === false || empty ? (
                                        content
                                      ) : (
                                        <TruncatedText mode={truncate}>{content}</TruncatedText>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                    </tbody>
                  </table>
                </div>

                {/* Stacked list, below 768px. */}
                <ul
                  aria-label={label}
                  aria-busy={loading || undefined}
                  className="divide-y divide-staff-line-subtle md:hidden"
                >
                  {showSkeleton
                    ? Array.from({ length: 6 }, (_, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                        <li key={index} aria-hidden className="flex flex-col gap-2 px-4 py-3">
                          <Skeleton className="h-3.5 w-2/3" />
                          <Skeleton className="h-3 w-1/2" />
                        </li>
                      ))
                    : rows.map((row, index) => {
                        const id = getRowId(row);
                        const selected = selectable && isSelected(id);
                        return (
                          <li
                            key={id}
                            ref={(element) => {
                              cardRefs.current[index] = element;
                            }}
                            onClick={(event) => onRowClick(event, index, row)}
                            {...rowLinkHandlers(row)}
                            data-staff-returned={returnedId === id || undefined}
                            className={cn(
                              "flex min-h-11 items-start gap-1 py-3 pr-4 pl-1 transition-colors",
                              !selectable && "pl-4",
                              openable && "cursor-pointer active:staff-overlay-pressed",
                              (selected || activeRowId === id) && "staff-overlay-selected",
                            )}
                          >
                            {selectable ? (
                              rowSelectable(row) ? (
                                // A 44px column the height of the row: the whole strip selects.
                                <span
                                  {...selectCellProps(index)}
                                  className="-my-3 flex w-11 shrink-0 cursor-pointer justify-center self-stretch pt-3.5"
                                >
                                  <StaffCheckbox
                                    aria-label={`Select row ${index + 1}`}
                                    checked={selected}
                                    onClick={passClickToCell}
                                  />
                                </span>
                              ) : (
                                <span aria-hidden className="w-11 shrink-0" />
                              )
                            ) : null}
                            <StackedBody lead={titleColumn?.stacked?.lead?.(row)}>
                              <div className="flex min-w-0 items-start justify-between gap-3">
                                <div
                                  className={cn(
                                    "min-w-0 flex-1 text-staff-sm font-medium text-staff-fg",
                                    // The title wraps to two lines before it is cut. A column that
                                    // wraps its own title (truncate: false) is not cut by the slot.
                                    titleColumn?.truncate !== false &&
                                      "line-clamp-2 whitespace-normal break-words",
                                  )}
                                >
                                  {titleColumn
                                    ? (titleColumn.stacked?.cell ?? titleColumn.cell)(row)
                                    : null}
                                </div>
                                {badgeColumns.length > 0 ? (
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {badgeColumns.map((column) => (
                                      <React.Fragment key={column.id}>
                                        {column.cell(row)}
                                      </React.Fragment>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                              {detailColumns.map((column) => {
                                const value = column.cell(row);
                                if (isEmptyCellValue(value)) return null;
                                return (
                                  <div
                                    key={column.id}
                                    data-mobile-slot="detail"
                                    className="min-w-0 break-words text-staff-xs text-staff-fg"
                                  >
                                    {value}
                                  </div>
                                );
                              })}
                              {metaColumns.length > 0 ? (
                                <div
                                  data-mobile-slot="meta"
                                  className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-staff-xs text-staff-muted"
                                >
                                  {metaColumns.map((column) => {
                                    const value = column.cell(row);
                                    // An empty fact takes no space, so the others stay aligned.
                                    if (isEmptyCellValue(value)) return null;
                                    return (
                                      <span
                                        key={column.id}
                                        className={cn(
                                          "min-w-0 truncate",
                                          column.numeric && "tabular-nums text-staff-fg",
                                        )}
                                      >
                                        {value}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : null}
                            </StackedBody>
                            {actionColumns.map((column) => (
                              <div key={column.id} className="-my-0.5 shrink-0 self-start">
                                {column.cell(row)}
                              </div>
                            ))}
                          </li>
                        );
                      })}
                </ul>
              </>
            )}

            {footer ? <div className="border-t border-staff-line">{footer}</div> : null}
          </div>

          {selectable && bulkActions ? (
            <BulkActionBar
              count={selectedCount}
              onClear={clearSelection}
              noun={noun}
              allMatching={allMatching}
              scopeAction={scopeAction}
            >
              {bulkActions(selectedRows, { allMatching, count: selectedCount })}
            </BulkActionBar>
          ) : null}
          <p aria-live="polite" className="sr-only">
            {selectedCount > 0
              ? `${allMatching ? "All " : ""}${COUNT.format(selectedCount)} selected`
              : ""}
          </p>
        </div>
      </TooltipProvider>
    </TableSelectionProvider>
  );
}
