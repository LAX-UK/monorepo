import { DefaultCeilingSettings } from "@/components/admin/bid-ceiling/default-ceiling-settings";
import { loadBiddingSettingsPage } from "@/lib/admin/bid-ceiling/load-bidding-settings-page";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { PLATFORM_ADMIN_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { FormPage, Notice } from "@auction/staff-ui";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Bidding",
  "The most any bid can be on lax bid, unless a sale or lot raises it.",
);

export default async function AdminBiddingSettingsPage() {
  await requireAdminCapability(PLATFORM_ADMIN_ACCESS, "/admin/settings/bidding");
  const load = await loadBiddingSettingsPage();

  return (
    <FormPage
      title="Bidding"
      description="Limits on bid amounts. A sale or a lot can raise the ceiling; every change needs a reason and is kept in the audit log."
    >
      {load.ok ? (
        <DefaultCeilingSettings view={load.view} />
      ) : (
        <Notice tone="warning" title="The setting could not load">
          lax bid did not answer. Try again in a moment.
        </Notice>
      )}
    </FormPage>
  );
}
