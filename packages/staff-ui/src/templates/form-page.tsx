"use client";

import { ReadOnlyView } from "@auction/ui/lax";
import type * as React from "react";
import { type StaffPermission, useStaffPageAccess } from "../access/staff-access.js";
import { AccessDeniedState, Skeleton, ViewOnlyBadge } from "../display/states.js";
import { PageHeader } from "../shell/page-header.js";
import type { ListPageAccess } from "./list-page.js";

export type FormPageProps = {
  /** StaffBreadcrumbs: section, the record being edited, this form. */
  breadcrumbs?: React.ReactNode;
  /** "New lot", "Edit lot". */
  title: React.ReactNode;
  /** One sentence: what the form is for, or what is locked. */
  description?: React.ReactNode;
  /** A status badge beside the title, for a setting whose state is the point of the page. */
  status?: React.ReactNode;
  /** TabNav when the record is edited in separate sections, each saved on its own. */
  tabs?: React.ReactNode;
  /** The one primary action of a page that is not a single form (e.g. "Book for a client"). */
  primaryAction?: React.ReactNode;
  /** A Notice about the whole form (e.g. a record synced elsewhere). */
  notice?: React.ReactNode;
  /** The form: FormSections, then its FormActions. */
  children: React.ReactNode;

  /**
   * How the page shows to the person. `read-only` shows "View only" in the header, drops the
   * primary action and renders the form as a `StaffReadOnly` view: values as read-only text, and
   * every `StaffButton` that `edits` (Save, Upload) left out (PRM-3). `denied` shows the
   * no-access state instead of the form.
   */
  access?: ListPageAccess;
  /** What changing this form needs; without an explicit `access`, people who lack it read only. */
  editRequires?: StaffPermission;
  /** The viewer's role, for "View only" (its tooltip); defaults to the roles the kit was given. */
  roleLabel?: string;
  /** What the form edits, for the no-access state: "Artworks". */
  resource?: string;
  requiredRole?: string;
};

/**
 * The staff create and edit page, in one fixed order: breadcrumbs, title and purpose, section
 * tabs, a notice, then the form at a reading width, so labels and fields stay close on wide
 * screens. Saving lives in the form's own actions, not the header.
 */
export function FormPage({
  breadcrumbs,
  title,
  description,
  status,
  tabs,
  primaryAction,
  notice,
  children,
  access: accessProp,
  editRequires,
  roleLabel: roleLabelProp,
  resource,
  requiredRole,
}: FormPageProps) {
  const page = useStaffPageAccess(accessProp, editRequires);
  const access = page.access;
  const roleLabel = roleLabelProp ?? page.roleLabel;
  const readOnly = access === "read-only";
  const denied = access === "denied";
  const statusNode =
    status || readOnly ? (
      <>
        {status}
        {readOnly ? <ViewOnlyBadge {...(roleLabel ? { role: roleLabel } : {})} /> : null}
      </>
    ) : null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        {...(breadcrumbs ? { breadcrumbs } : {})}
        {...(description && !denied ? { description } : {})}
        {...(statusNode && !denied ? { status: statusNode } : {})}
        {...(tabs && !denied ? { tabs } : {})}
        {...(primaryAction && access === "full" ? { primaryAction } : {})}
      />
      {denied ? (
        <div className="rounded-staff-lg border border-staff-line bg-staff-surface">
          <AccessDeniedState
            page={resource ?? "this page"}
            {...(requiredRole ? { openedBy: requiredRole } : {})}
          />
        </div>
      ) : (
        <>
          {notice}
          <div className="flex w-full max-w-[1040px] min-w-0 flex-col gap-6">
            {readOnly ? <ReadOnlyView>{children}</ReadOnlyView> : children}
          </div>
        </>
      )}
    </div>
  );
}

/** A form page while it loads: its title, then sections of label and field placeholders. */
export function FormPageSkeleton({ title, sections = 3 }: { title: string; sections?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <PageHeader title={title} />
      <div className="flex w-full max-w-[1040px] flex-col gap-6">
        {Array.from({ length: sections }, (_, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder sections have no identity
            key={index}
            className="grid gap-4 border-b border-staff-line-subtle pb-6 last:border-b-0 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8"
          >
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-44" />
            </div>
            <div className="flex flex-col gap-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
