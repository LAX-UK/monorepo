import { PageCoverForm } from "@/components/admin/page-covers/page-cover-form";
import { StaffBreadcrumbs } from "@/components/admin/staff/staff-breadcrumbs";
import { loadPageCoversPage } from "@/lib/admin/page-covers/load-page-covers-page";
import { PAGE_COVER_PAGES } from "@/lib/admin/page-covers/page-cover-pages";
import { PAGE_PICTURES_PATH } from "@/lib/admin/page-covers/page-covers-list.vm";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { PAGE_COVERS_ACCESS, PAGE_COVERS_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { FormPage, Notice } from "@auction/staff-ui";
import { userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Page picture",
  "Choose the cover picture of a content page.",
);

export default async function AdminPagePicturePage({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page: key } = await params;
  const page = PAGE_COVER_PAGES.find((candidate) => candidate.key === key);
  if (!page) notFound();

  const user = await requireAdminCapability(
    PAGE_COVERS_READ_ACCESS,
    `${PAGE_PICTURES_PATH}/${key}`,
  );
  const { covers, loadError } = await loadPageCoversPage();
  const canEdit = userHasAccessTo(user.role, user.staffRoles, PAGE_COVERS_ACCESS);

  return (
    <FormPage
      breadcrumbs={
        <StaffBreadcrumbs
          items={[{ label: "Page pictures", href: PAGE_PICTURES_PATH }, { label: page.label }]}
        />
      }
      title={`${page.label} page picture`}
      description={`The cover of ${page.path}. Without a picture it shows ${page.automatic}.`}
    >
      {covers ? (
        <PageCoverForm page={page} saved={covers[page.key] ?? null} canEdit={canEdit} />
      ) : (
        <Notice tone="warning" title="The picture could not load">
          {loadError}
        </Notice>
      )}
    </FormPage>
  );
}
