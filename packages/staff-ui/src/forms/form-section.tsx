"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

/**
 * A group of related fields with its title and purpose on the left (from `lg`) and the fields on
 * the right, Stripe-settings style. Stacks on narrower screens. Sections are separated by a
 * hairline, not boxed, so long forms stay calm.
 */
export function FormSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const headingId = React.useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "grid min-w-0 gap-4 border-b border-staff-line-subtle pb-6 last:border-b-0 last:pb-0 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="font-staff text-staff-md font-semibold text-staff-fg">
          {title}
        </h2>
        {description ? <p className="text-staff-sm text-staff-muted">{description}</p> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

/** Fields side by side from `sm`, e.g. carrier and tracking number: the kit row (labels and controls stay aligned). */
export { FieldRow } from "@auction/ui/lax";

/**
 * The form's actions: primary last (right), aligned to the fields. `sticky` keeps them in view at
 * the foot of the window on long forms, on the page surface with a hairline above. `start` holds
 * what sits apart on the left (Cancel, a save status).
 */
export function FormActions({
  children,
  start,
  sticky = false,
  className,
}: {
  children: React.ReactNode;
  start?: React.ReactNode;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        start ? "justify-between" : "justify-end",
        sticky &&
          "sticky bottom-0 z-10 -mx-4 border-t border-staff-line bg-staff-canvas px-4 py-3 sm:-mx-6 sm:px-6",
        className,
      )}
    >
      {start ? <div className="flex flex-wrap items-center gap-2">{start}</div> : null}
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** What to fix after a failed submit: the kit's one error summary, under its staff name. */
export { ErrorSummary as FormErrorSummary } from "@auction/ui/lax/error-summary";
export type { ErrorSummaryProps as FormErrorSummaryProps } from "@auction/ui/lax/error-summary";

/**
 * Irreversible or account-level actions, kept apart at the foot of a record page: a red-ruled
 * card, each action a row with what it does on the left and its button on the right.
 */
export function DangerZone({
  title = "Danger zone",
  children,
  className,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn("rounded-staff-lg border border-staff-danger/35 bg-staff-surface", className)}
    >
      <h2 className="border-b border-staff-danger/20 px-4 py-3 font-staff text-staff-md font-semibold text-staff-danger">
        {title}
      </h2>
      <div className="divide-y divide-staff-line-subtle">{children}</div>
    </section>
  );
}

export function DangerZoneAction({
  title,
  description,
  action,
}: {
  title: string;
  description: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-staff-sm font-medium text-staff-fg">{title}</p>
        <p className="text-staff-sm text-staff-muted">{description}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
