"use client";

import { PageHeader } from "../shell/page-header.js";
import { SheetDropzone, SheetFormSections, SheetPickers } from "./sheet-forms.js";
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
 */
export function StaffKitSheet() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Staff kit"
        description="Every staff component in each state, at the staff density."
      />
      <SheetListPage />
      <SheetDataTable />
      <SheetViewsAndFilters />
      <SheetDetail />
      <SheetKeyValue />
      <SheetStats />
      <SheetTimeline />
      <SheetAttention />
      <SheetShell />
      <SheetPickers />
      <SheetDropzone />
      <SheetFormSections />
      <SheetCopy />
    </div>
  );
}
