"use client";

import { PageHeader } from "../shell/page-header.js";
import { SheetCharts } from "./sheet-charts.js";
import { SheetConfirmDialogs } from "./sheet-dialogs.js";
import { SheetDropzone, SheetFormSections, SheetPickers } from "./sheet-forms.js";
import { SheetAgenda, SheetLiveSales, SheetProgressRows } from "./sheet-home.js";
import { SheetDataTable, SheetListPage, SheetViewsAndFilters } from "./sheet-lists.js";
import {
  SheetAttention,
  SheetCopy,
  SheetDetail,
  SheetKeyValue,
  SheetStats,
  SheetTimeline,
} from "./sheet-records.js";
import { SheetShell } from "./sheet-shell.js";

/**
 * The reference sheet of the staff kit: every staff component in each of its states, at the staff
 * density, built from the real components. Shown inside a staff shell by each staff app.
 *
 * The sheet's own title is the page's `h1`; pass `withHeader={false}` when the host page already
 * has one. The page-level demos (ListPage, DetailPage, PageHeader) draw their own `h1` inside
 * their section, because that is what the real component renders; they are examples, not page
 * headings.
 */
export function StaffKitSheet({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      {withHeader ? (
        <PageHeader
          title="Staff kit"
          description="Every staff component in each state, at the staff density."
        />
      ) : null}
      <SheetListPage />
      <SheetDataTable />
      <SheetViewsAndFilters />
      <SheetDetail />
      <SheetKeyValue />
      <SheetStats />
      <SheetCharts />
      <SheetTimeline />
      <SheetAttention />
      <SheetLiveSales />
      <SheetAgenda />
      <SheetProgressRows />
      <SheetShell />
      <SheetPickers />
      <SheetDropzone />
      <SheetFormSections />
      <SheetConfirmDialogs />
      <SheetCopy />
    </div>
  );
}
