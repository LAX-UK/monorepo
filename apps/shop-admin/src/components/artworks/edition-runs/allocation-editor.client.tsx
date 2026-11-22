"use client";

import {
  type AllocationText,
  type RunFormValues,
  allocationTotalText,
  allocationTotals,
  formNumberingText,
  runFieldId,
} from "@/lib/edition-run-form";
import { EDITION_RUN_MAX_SIZE, EDITION_RUN_MIN_SIZE } from "@auction/shop-contracts";
import { ChoiceFieldset, Field, ProgressBar, TextInput, cn } from "@auction/staff-ui";
import { CircleAlert } from "@auction/staff-ui/icons";
import type * as React from "react";

const ROWS: ReadonlyArray<{ key: keyof AllocationText; label: string }> = [
  { key: "buyer", label: "Buyer of the original" },
  { key: "artist", label: "Artist" },
  { key: "lax", label: "LAX" },
];

/**
 * Who holds the prints, one row per owner: a number, its share as a bar, and a live total that
 * turns to the danger colour while it is not right. Shared by a custom limited run (counts that
 * add up to the size) and an open edition (a ratio applied to every batch), so both read and
 * behave the same.
 */
export function AllocationRows({
  id,
  legend,
  description,
  counts,
  error,
  max,
  total,
  buyerHint,
  shareOf,
  disabled = false,
  onChange,
}: {
  /** The fieldset's id (for the error summary); each input is `${id}-${owner}`. */
  id: string;
  legend: string;
  description?: React.ReactNode;
  counts: AllocationText;
  error?: string | undefined;
  /** What each bar is measured against: the run's size, or the ratio's total. */
  max: number;
  total: { text: string; complete: boolean };
  /** Shown under "Buyer of the original", such as "Needs a linked original". */
  buyerHint?: string | null;
  /** How each bar is named to assistive tech: "Artist: share of the run". */
  shareOf: "run" | "ratio" | "batch";
  disabled?: boolean;
  onChange: (counts: AllocationText) => void;
}) {
  return (
    <ChoiceFieldset
      legend={legend}
      {...(description ? { description } : {})}
      id={id}
      error={error}
      disabled={disabled}
    >
      <ul className="flex flex-col divide-y divide-staff-line-subtle rounded-staff-lg border border-staff-line">
        {ROWS.map((row) => {
          const inputId = `${id}-${row.key}`;
          const count = Number(counts[row.key].trim() || 0);
          const hint = row.key === "buyer" ? buyerHint : null;
          return (
            <li
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:grid-cols-[minmax(0,12rem)_5rem_minmax(0,1fr)]"
            >
              <label htmlFor={inputId} className="flex min-w-0 flex-col">
                <span className="text-staff-sm font-medium text-staff-fg">{row.label}</span>
                {hint ? <span className="text-staff-xs text-staff-muted">{hint}</span> : null}
              </label>
              <TextInput
                id={inputId}
                inputMode="numeric"
                autoComplete="off"
                size="sm"
                value={counts[row.key]}
                invalid={Boolean(error)}
                className="text-right tabular-nums"
                onChange={(event) => onChange({ ...counts, [row.key]: event.target.value })}
              />
              <ProgressBar
                value={Number.isFinite(count) ? count : 0}
                max={max}
                label={`${row.label}: share of the ${shareOf}`}
                className="col-span-2 sm:col-span-1"
              />
            </li>
          );
        })}
      </ul>
      <p
        aria-live="polite"
        className={cn(
          "flex items-center gap-1.5 text-staff-sm tabular-nums",
          total.complete ? "text-staff-muted" : "font-medium text-staff-danger",
        )}
      >
        {total.complete ? null : <CircleAlert aria-hidden className="size-3.5 shrink-0" />}
        {total.text}
      </p>
    </ChoiceFieldset>
  );
}

/**
 * A custom run's size and who holds its prints (see AllocationRows), and how the numbers fall
 * (buyers first, then the artist, then LAX).
 */
export function AllocationEditor({
  values,
  errors,
  linkedToOriginal,
  disabled = false,
  onChange,
}: {
  values: RunFormValues;
  errors: { size?: string | undefined; allocation?: string | undefined };
  linkedToOriginal: boolean;
  disabled?: boolean;
  onChange: (patch: Partial<RunFormValues>) => void;
}) {
  const totals = allocationTotals(values);
  const numbering = formNumberingText(values);

  return (
    <div className="flex flex-col gap-4">
      <Field
        label="Size"
        description={`${EDITION_RUN_MIN_SIZE} to ${EDITION_RUN_MAX_SIZE} prints`}
        error={errors.size}
        id={runFieldId("size")}
        disabled={disabled}
      >
        <TextInput
          inputMode="numeric"
          autoComplete="off"
          value={values.sizeText}
          trailing={<span className="text-staff-muted">prints</span>}
          boxClassName="sm:max-w-40"
          className="tabular-nums"
          onChange={(event) => onChange({ sizeText: event.target.value })}
        />
      </Field>
      <AllocationRows
        id={runFieldId("allocation")}
        legend="Who holds the prints"
        counts={values.allocation}
        error={errors.allocation}
        max={totals.size ?? 0}
        total={allocationTotalText(totals)}
        buyerHint={linkedToOriginal ? null : "Needs a linked original"}
        shareOf="run"
        disabled={disabled}
        onChange={(allocation) => onChange({ allocation })}
      />
      {numbering ? <p className="text-staff-sm text-staff-muted">{numbering}</p> : null}
    </div>
  );
}
