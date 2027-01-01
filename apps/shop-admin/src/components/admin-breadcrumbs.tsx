"use client";

import { RecordTrailPager, useRecordTrail } from "@/components/records/record-trail.client";
import { BreadcrumbRow, StaffBreadcrumbs, type StaffLinkComponent } from "@auction/staff-ui";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

/**
 * Trail from a detail page back to its list; the last crumb is the page itself. On a record page
 * opened from a list, it leads back to that list as it was and carries the list's pager.
 */
export function AdminBreadcrumbs({
  list,
  current,
}: {
  list: { label: string; href: string };
  current: string;
}) {
  const trail = useRecordTrail();
  const back = trail?.list ?? list;
  const crumbs = (
    <StaffBreadcrumbs
      Link={NextLink}
      items={[{ label: back.label, href: back.href }, { label: current }]}
    />
  );
  if (!trail) return crumbs;
  return <BreadcrumbRow breadcrumbs={crumbs} pager={<RecordTrailPager trail={trail} />} />;
}
