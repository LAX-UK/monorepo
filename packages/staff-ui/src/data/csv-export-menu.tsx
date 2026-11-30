"use client";

import { ChevronDown, Download } from "lucide-react";
import { type StaffPermission, useStaffCan } from "../access/staff-access.js";
import { StaffButton } from "../primitives/button.js";
import {
  StaffMenu,
  StaffMenuContent,
  StaffMenuItem,
  StaffMenuTrigger,
} from "../primitives/menu.js";

/**
 * What to export: the rows on screen (`shown`), every row the search and filters match across
 * all pages (`filtered`), or the whole list (`all`).
 */
export type CsvExportScope = "shown" | "filtered" | "all";

const COUNT = new Intl.NumberFormat("en-GB");

type ExportChoice = { scope: CsvExportScope; label: string; disabled?: boolean };

/**
 * The menu's choices, first the one that follows the list as it is filtered, then the whole list
 * when the two differ. Each says how many rows it will export.
 */
export function csvExportChoices({
  noun,
  shown,
  total,
  matching,
}: {
  noun: string;
  shown: number;
  total: number;
  matching?: number;
}): readonly ExportChoice[] {
  const all: ExportChoice = { scope: "all", label: `All ${COUNT.format(total)} ${noun}, as CSV` };
  if (matching !== undefined) {
    if (matching === total) return [all];
    return [
      {
        scope: "filtered",
        label: `The ${COUNT.format(matching)} matching the filters, as CSV`,
        disabled: matching === 0,
      },
      all,
    ];
  }
  if (shown === total) return [{ ...all, scope: "shown", disabled: shown === 0 }];
  return [
    { scope: "shown", label: `The ${COUNT.format(shown)} shown, as CSV`, disabled: shown === 0 },
    all,
  ];
}

/**
 * Export as CSV, following the search and filters in force, and saying how many rows each choice
 * gives. A list that pages on the server passes `matching` (every row the filters match, across
 * pages), so the export follows the filters and not just the page on screen. Offered only when
 * there is something to export, and only to people who may export (`requires`).
 */
export function CsvExportMenu({
  noun,
  shown,
  total,
  matching,
  onExport,
  exporting = false,
  requires,
}: {
  /** What a row is, in the plural: "documents", "staff members". */
  noun: string;
  /** Rows on screen. */
  shown: number;
  /** Rows in the whole list, before search and filters. */
  total: number;
  /**
   * Rows the current search and filters match across every page, for lists that page on the
   * server. The first choice then exports these (`filtered`) rather than the page on screen.
   */
  matching?: number;
  onExport: (scope: CsvExportScope) => void;
  /** An export is being prepared: the button shows it is busy. */
  exporting?: boolean;
  requires?: StaffPermission;
}) {
  const permitted = useStaffCan(requires);
  if (total === 0 || !permitted) return null;
  const choices = csvExportChoices({
    noun,
    shown,
    total,
    ...(matching !== undefined ? { matching } : {}),
  });
  return (
    <StaffMenu>
      <StaffMenuTrigger asChild>
        <StaffButton
          size="sm"
          variant="secondary"
          icon={<Download aria-hidden />}
          loading={exporting}
        >
          Export
          <ChevronDown aria-hidden className="size-3.5" />
        </StaffButton>
      </StaffMenuTrigger>
      <StaffMenuContent align="end">
        {choices.map((choice) => (
          <StaffMenuItem
            key={choice.scope}
            {...(choice.disabled ? { disabled: true } : {})}
            onSelect={() => onExport(choice.scope)}
          >
            {choice.label}
          </StaffMenuItem>
        ))}
      </StaffMenuContent>
    </StaffMenu>
  );
}
