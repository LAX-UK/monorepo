import { PageCoverForm } from "@/components/admin/page-covers/page-cover-form";
import { PageCoverLoadError } from "@/components/admin/page-covers/page-cover-load-error";
import { StaffBreadcrumbs } from "@/components/admin/staff/staff-breadcrumbs";
import { loadPageCoversPage } from "@/lib/admin/page-covers/load-page-covers-page";
import {
  PAGE_COVER_PAGES,
  PAGE_PICTURES_PATH,
  pageCoverFormPath,
} from "@/lib/admin/page-covers/page-cover-pages";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { PAGE_COVERS_ACCESS, PAGE_COVERS_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { FormPage } from "@auction/staff-ui";
import { PAGE_COVER_KEYS, isPageCoverKey, userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Page picture",
  "Choose the cover picture of a content page.",
);

/**
 * Only the pages that can have a cover exist as routes, so any other address is answered with a
 * real 404 before the page streams behind its loading state (a status cannot change once sent).
 */
export const dynamicParams = false;

export function generateStaticParams(): { page: string }[] {
  return PAGE_COVER_KEYS.map((page) => ({ page }));
}

export default async function AdminPagePicturePage({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page: key } = await params;
  // Access comes first, so staff without it learn nothing about which pages exist.
  const user = await requireAdminCapability(
    PAGE_COVERS_READ_ACCESS,
    isPageCoverKey(key) ? pageCoverFormPath(key) : PAGE_PICTURES_PATH,
  );
  const page = isPageCoverKey(key)
    ? PAGE_COVER_PAGES.find((candidate) => candidate.key === key)
    : undefined;
  if (!page) notFound();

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
      access={canEdit ? "full" : "read-only"}
    >
      {covers ? (
        <PageCoverForm page={page} saved={covers[page.key] ?? null} />
      ) : (
        <PageCoverLoadError message={loadError} />
      )}
    </FormPage>
  );
}
