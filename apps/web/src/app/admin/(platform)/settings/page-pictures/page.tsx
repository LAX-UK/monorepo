import { PageCoversStaffList } from "@/components/admin/page-covers/page-covers-staff-list";
import { loadPageCoversPage } from "@/lib/admin/page-covers/load-page-covers-page";
import { PAGE_PICTURES_PATH } from "@/lib/admin/page-covers/page-cover-pages";
import { toPageCoverRows } from "@/lib/admin/page-covers/page-covers-list.vm";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { PAGE_COVERS_ACCESS, PAGE_COVERS_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Page pictures",
  "The cover pictures of the Sell, About and Private sales pages.",
);

export default async function AdminPagePicturesPage() {
  const user = await requireAdminCapability(PAGE_COVERS_READ_ACCESS, PAGE_PICTURES_PATH);
  const { covers, loadError } = await loadPageCoversPage();

  return (
    <PageCoversStaffList
      rows={covers ? toPageCoverRows(covers) : []}
      loadError={loadError}
      canEdit={userHasAccessTo(user.role, user.staffRoles, PAGE_COVERS_ACCESS)}
    />
  );
}
