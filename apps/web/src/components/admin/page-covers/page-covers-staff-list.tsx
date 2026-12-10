"use client";

import { useStaffListNavigation } from "@/components/admin/staff/use-staff-list-navigation";
import {
  type PageCoverRow,
  pageCoverHref,
  pictureSummary,
} from "@/lib/admin/page-covers/page-covers-list.vm";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import {
  type DataColumn,
  ListPage,
  PrimaryCell,
  StackedCell,
  StaffDate,
  StaffStatusBadge,
} from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

type Props = {
  rows: PageCoverRow[];
  loadError: string | null;
  canEdit: boolean;
};

/**
 * The content pages whose cover picture staff choose, with what each shows now. Everyone who can
 * open the screen sees the list; catalogue editors open a page to choose, change or remove its
 * picture.
 */
export function PageCoversStaffList({ rows, loadError, canEdit }: Props) {
  const router = useRouter();
  const { Link } = useStaffListNavigation();

  const columns = useMemo<DataColumn<PageCoverRow>[]>(
    () => [
      {
        id: "page",
        header: "Page",
        width: "28%",
        mobile: "title",
        cell: (row) => (
          <PrimaryCell
            href={pageCoverHref(row)}
            Link={Link}
            secondary={row.page.path}
            thumbnail={{
              src: row.pick ? resolveMediaSrc(row.pick.imageKey) : null,
              missingLabel: "No picture chosen",
            }}
          >
            {row.page.label}
          </PrimaryCell>
        ),
      },
      {
        id: "picture",
        header: "Cover picture",
        mobile: "meta",
        truncate: false,
        cell: (row) => {
          const summary = pictureSummary(row);
          return <StackedCell secondary={summary.secondary}>{summary.primary}</StackedCell>;
        },
      },
      {
        id: "status",
        header: "Status",
        width: "150px",
        hideBelow: "md",
        mobile: "hidden",
        truncate: false,
        cell: (row) => (
          <StaffStatusBadge
            status={
              row.pick
                ? { label: "Picture chosen", tone: "success" }
                : { label: "Automatic", tone: "neutral" }
            }
          />
        ),
      },
      {
        id: "updated",
        header: "Updated",
        width: "180px",
        hideBelow: "lg",
        mobile: "hidden",
        truncate: false,
        cell: (row) => (row.pick ? <StaffDate value={row.pick.updatedAt} /> : "—"),
      },
    ],
    [Link],
  );

  return (
    <ListPage<PageCoverRow>
      title="Page pictures"
      description="The cover picture of each content page. A page with no picture shows its automatic cover until you choose one."
      Link={Link}
      listKey="bid-admin.page-pictures"
      access={canEdit ? "full" : "read-only"}
      resultCount={`${rows.length} pages`}
      filtered={false}
      error={loadError ? { description: loadError, onRetry: () => router.refresh() } : null}
      empty={{
        title: "No pages to choose pictures for",
        description: "Pages that carry a cover picture are listed here.",
      }}
      noResults={{ noun: "pages" }}
      table={{
        label: "Page pictures",
        columns,
        data: rows,
        getRowId: (row) => row.page.key,
        rowHref: pageCoverHref,
        lockedColumns: ["page"],
      }}
    />
  );
}
