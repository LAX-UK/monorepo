import { getHomePagePreview } from "@/components/admin/home-page/get-home-page-preview.server";
import { HomePagePreviewSection } from "@/components/admin/home-page/home-page-preview";
import { HomeSellingImageSetting } from "@/components/admin/home-page/home-selling-image-setting";
import { loadHomePageSettingsPage } from "@/lib/admin/home-page/load-home-page-settings-page";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { SALES_ACCESS, SALES_READ_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { FormPage, Notice } from "@auction/staff-ui";
import { userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Home page",
  "Choices for the lax bid home page that belong to no sale.",
);

export default async function AdminHomePageSettingsPage() {
  const user = await requireAdminCapability(SALES_READ_ACCESS, "/admin/settings/home-page");
  const [preview, { sellingImageKey, loadError }] = await Promise.all([
    getHomePagePreview(),
    loadHomePageSettingsPage(),
  ]);
  const canEdit = userHasAccessTo(user.role, user.staffRoles, SALES_ACCESS);

  return (
    <FormPage
      title="Home page"
      description="What the home page shows now, and choices that belong to no sale. Covers, featured lots and pins are set on each sale."
    >
      <HomePagePreviewSection result={preview} canEdit={canEdit} />
      {loadError ? (
        <Notice tone="warning" title="The setting could not load">
          {loadError}
        </Notice>
      ) : (
        <HomeSellingImageSetting imageKey={sellingImageKey} canEdit={canEdit} />
      )}
    </FormPage>
  );
}
