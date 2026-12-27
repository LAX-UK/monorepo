import { AdminRetryButton } from "@/components/admin-retry-button.client";
import type { AdminFetchResult } from "@/server/application/load-admin-data";
import {
  AccessDeniedState,
  EmptyState,
  ErrorState,
  PageHeader,
  StaffButtonLink,
  type StaffLinkComponent,
  loadFailedTitle,
} from "@auction/staff-ui";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

/** The LAX Admin home a locked page sends people back to. */
export const ADMIN_HOME_HREF = "/overview";

/** Why a page is locked, in plain words: the one sentence naming the missing permission. */
export type AdminDeniedReason = string;

export type AdminPageFailureStatus = Exclude<
  AdminFetchResult<unknown>["status"],
  "ok" | "unauthorized"
>;

const FAILED_BODY = "Something went wrong on our side. Try again in a moment.";

export function AdminFetchState({
  status,
  title,
  deniedReason,
}: {
  status: AdminPageFailureStatus;
  /** The page's nav label ("Orders"): what was locked, or what failed to load. */
  title?: string;
  /** For a locked page: the missing permission in one plain sentence. */
  deniedReason?: AdminDeniedReason;
}) {
  if (status === "forbidden") {
    return (
      <div className="rounded-staff-lg border border-staff-line bg-staff-surface">
        <AccessDeniedState
          page={title ?? "this page"}
          {...(deniedReason ? { reason: deniedReason } : {})}
          actions={
            <StaffButtonLink href={ADMIN_HOME_HREF} Link={NextLink} size="sm" variant="secondary">
              Back to LAX Admin home
            </StaffButtonLink>
          }
        />
      </div>
    );
  }
  return (
    <div className="rounded-staff-lg border border-staff-line bg-staff-surface">
      {status === "failed" ? (
        <ErrorState
          title={loadFailedTitle(title)}
          description={FAILED_BODY}
          action={<AdminRetryButton />}
        />
      ) : (
        <EmptyState
          title="Not available here"
          description="This section is turned off on this environment."
        />
      )}
    </div>
  );
}

/** A page whose data could not be loaded: its heading, so staff know where they are, then why. */
export function AdminFailedPage({
  title,
  status,
  deniedReason,
}: {
  title: string;
  status: AdminPageFailureStatus;
  deniedReason?: AdminDeniedReason;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} />
      <AdminFetchState status={status} title={title} {...(deniedReason ? { deniedReason } : {})} />
    </div>
  );
}
