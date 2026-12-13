import type * as React from "react";
import { cn } from "../lib/cn.js";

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
