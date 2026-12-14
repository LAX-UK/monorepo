import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { StaffKitSheet } from "@auction/staff-ui/kit";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Staff kit",
  "Every staff component in each state, in the real staff shell.",
);

/**
 * The reference sheet of the staff kit (`@auction/staff-ui/kit`), next to the LAX system sheet at
 * `/admin/kit`. Every staff member can open it.
 *
 * The file is `page.kit.tsx`, so this is a route only in `next dev` and in builds with
 * `LAX_STAFF_KIT_PAGES=1` (the test image); deploy and CI size builds contain no kit page. The
 * LAX system sheet one level up stays a normal page, so the route set of a deploy build is
 * unchanged.
 */
export default function AdminStaffKitPage() {
  return <StaffKitSheet withHeader={false} />;
}
