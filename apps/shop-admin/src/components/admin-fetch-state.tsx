import { AdminRetryButton } from "@/components/admin-retry-button.client";
import type { AdminFetchResult } from "@/server/application/load-admin-data";
import {
  AccessDeniedState,
  EmptyState,
  ErrorState,
  PageHeader,
  loadFailedTitle,
} from "@auction/staff-ui";

export type AdminPageFailureStatus = Exclude<
  AdminFetchResult<unknown>["status"],
  "ok" | "unauthorized"
>;

const FAILED_BODY = "Something went wrong on our side. Try again in a moment.";

export function AdminFetchState({
  status,
  title,
}: {
  status: AdminPageFailureStatus;
  /** The page's nav label ("Orders"): what was locked, or what failed to load. */
  title?: string;
}) {
  if (status === "forbidden") {
    return (
      <div className="rounded-staff-lg border border-staff-line bg-staff-surface">
        <AccessDeniedState resource={title ?? "this page"} />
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
}: {
  title: string;
  status: AdminPageFailureStatus;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} />
      <AdminFetchState status={status} title={title} />
    </div>
  );
}
