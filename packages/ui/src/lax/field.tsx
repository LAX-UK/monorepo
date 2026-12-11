"use client";

import { CircleAlert } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { FieldRowContext, useInFieldRow } from "./field-row.js";

const ReadOnlyContext = React.createContext(false);

/**
 * Marks everything below it as a view of a record, not a form: fields show their values at
 * normal contrast with no editing affordance, selects and checkboxes show the chosen value, and
 * the controls that would change it are left to each page's own permission checks.
 */
export function ReadOnlyView({
  readOnly = true,
  children,
}: {
  readOnly?: boolean;
  children: React.ReactNode;
}) {
  const inherited = React.useContext(ReadOnlyContext);
  return (
    <ReadOnlyContext.Provider value={readOnly || inherited}>{children}</ReadOnlyContext.Provider>
  );
}

/** Whether the surrounding form is being shown as a read-only view. */
export function useReadOnlyView(): boolean {
  return React.useContext(ReadOnlyContext);
}

export type FieldContextValue = {
  controlId: string;
  /** The label's id, for controls that are not labelable elements and name themselves with it. */
  labelId: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
  disabled: boolean;
  /** The form is a read-only view: controls show their value as content. */
  readOnly: boolean;
};

const FieldContext = React.createContext<FieldContextValue | null>(null);

/** The ids and state a control inside a `Field` needs for its label, hint and error. */
export function useField(): FieldContextValue | null {
  return React.useContext(FieldContext);
}

export type FieldProps = {
  label: React.ReactNode;
  /** Short guidance under the label, read with the control. */
  description?: React.ReactNode;
  /** Shown under the control and announced; marks the control invalid. */
  error?: string | null | undefined;
  /** Announces the error as it appears: for a field that already has focus when it fails. */
  announce?: boolean;
  /**
   * Marks the label "Optional" instead; required is the default. This is the one way to mark an
   * optional field (CSW-16): never type "(optional)" into the label, and never mark required
   * fields with an asterisk. Controls inside a required field set `aria-required`.
   */
  optional?: boolean;
  /** With `optional`, drops the visible "Optional" mark: for filters, where every field is optional. */
  quiet?: boolean;
  /** Keeps the label for assistive technology only, for a lone control whose purpose is plain (a search or sign-up box). */
  labelHidden?: boolean;
  disabled?: boolean;
  /** Use when the control renders its own id (e.g. a picker trigger). */
  id?: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * Label, guidance, control and inline error in one vertical rhythm (label 20, gap 6, control,
 * gap 6, message 16; client density: 13/20). Controls inside read their ids from context, so every input is labelled
 * and described without wiring ids by hand.
 */
export function Field({
  label,
  description,
  error,
  announce = false,
  optional = false,
  quiet = false,
  labelHidden = false,
  disabled = false,
  id,
  className,
  children,
}: FieldProps) {
  const readOnly = useReadOnlyView();
  const inRow = useInFieldRow();
  const autoId = React.useId();
  const controlId = id ?? `field-${autoId}`;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const labelId = `${controlId}-label`;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;
  const value = React.useMemo(
    () => ({
      controlId,
      labelId,
      describedBy,
      invalid: Boolean(error),
      required: !optional,
      disabled,
      readOnly,
    }),
    [controlId, labelId, describedBy, error, optional, disabled, readOnly],
  );

  const slot = (name: string) => (inRow ? { "data-lax-slot": name } : {});
  // A field inside this one (a picker's own, a portalled panel) is not placed on the row's grid.
  const controls = (
    <FieldRowContext.Provider value={false}>
      <FieldContext.Provider value={value}>{children}</FieldContext.Provider>
    </FieldRowContext.Provider>
  );

  return (
    <div
      {...(inRow ? { "data-lax-row-field": "" } : {})}
      className={cn(
        inRow ? "min-w-0" : "flex min-w-0 flex-col gap-1.5",
        // The error bar sits in the gutter, so an errored field never shifts the layout, and it
        // marks the field without relying on colour alone.
        error &&
          "relative before:absolute before:inset-y-0 before:-left-2.5 before:w-[3px] before:rounded-full before:bg-lax-danger",
        className,
      )}
    >
      <div
        {...slot("header")}
        {...(inRow && labelHidden ? { "data-label-hidden": "" } : {})}
        className={cn(!inRow && "flex flex-col gap-0.5", labelHidden && "sr-only")}
      >
        <label
          id={labelId}
          htmlFor={controlId}
          {...slot("label")}
          className={cn(
            "flex items-baseline gap-2 text-lax-ui font-medium text-lax-fg",
            disabled && "text-lax-disabled-fg",
          )}
        >
          {label}
          {optional && !quiet ? (
            <span className="text-lax-12 font-normal text-lax-subtle">Optional</span>
          ) : null}
        </label>
        {description ? (
          <p id={descriptionId} {...slot("description")} className="text-lax-12 text-lax-muted">
            {description}
          </p>
        ) : null}
      </div>
      {inRow ? (
        <div {...slot("control")} className="flex min-w-0 flex-col gap-1.5">
          {controls}
        </div>
      ) : (
        controls
      )}
      {error ? (
        <FieldError id={errorId} announce={announce} inRow={inRow}>
          {error}
        </FieldError>
      ) : null}
    </div>
  );
}

/**
 * The inline error under a control: an icon, the message in the danger colour. `Field` uses it
 * for its own control; a checkbox or radio row that stands outside a `Field` uses it directly,
 * with the id its control names in `aria-describedby`.
 */
export function FieldError({
  id,
  announce = false,
  inRow = false,
  children,
}: {
  id?: string | undefined;
  announce?: boolean | undefined;
  /** Set by `Field` inside a `FieldRow`: the message sits on the row's error grid row. */
  inRow?: boolean | undefined;
  children: React.ReactNode;
}) {
  return (
    <p
      {...(id ? { id } : {})}
      {...(announce ? { role: "alert" } : {})}
      {...(inRow ? { "data-lax-slot": "error" } : {})}
      className="flex items-start gap-1.5 text-lax-12 font-medium text-lax-danger in-data-[lax-density=client]:text-lax-13 in-data-[lax-density=client]:leading-5"
    >
      <CircleAlert
        aria-hidden
        className="mt-px size-3.5 shrink-0 in-data-[lax-density=client]:mt-[3px]"
      />
      {children}
    </p>
  );
}
