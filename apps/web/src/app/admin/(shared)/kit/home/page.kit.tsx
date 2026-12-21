import { HomeChartsKitSheet } from "@/components/admin/home/home-charts-kit-sheet";
import { HomePageLink, HomeStateLink } from "@/components/admin/home/home-link";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { PageHeader } from "@auction/staff-ui";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Home charts",
  "The Bid admin home's KPI band and charts, for each role, in every state.",
);

/**
 * The Home KPI band and charts row, for each role and in every state, drawn from fixtures through
 * the same model and components the new Home uses. Next to the staff kit sheet at
 * `/admin/kit/staff`, and like it a route only in `next dev` and in builds with
 * `LAX_STAFF_KIT_PAGES=1` (the file is `page.kit.tsx`); a deploy build contains no such page.
 */
export default function AdminHomeChartsKitPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Home charts"
        description="The KPI band and the charts row for each role, in every state, from fixtures."
      />
      <HomeChartsKitSheet Link={HomePageLink} StateLink={HomeStateLink} />
    </div>
  );
}
