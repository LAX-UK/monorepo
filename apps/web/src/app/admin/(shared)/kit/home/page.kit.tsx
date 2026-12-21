import { HomeChartsKitSheet } from "@/components/admin/home/home-charts-kit-sheet";
import { HomePageLink, HomeStateLink } from "@/components/admin/home/home-link";
import {
  HomeWorkKitSheet,
  resolveHomeWorkSheet,
} from "@/components/admin/home/home-work-kit-sheet";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { PageHeader } from "@auction/staff-ui";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Home",
  "The Bid admin home's KPI band, charts and work sections, for each role, in every state.",
);

/**
 * The new Home for each role and in every state, drawn from fixtures through the same model and
 * components the page uses: the KPI band and charts, then the work sections (live strip, Needs
 * you, Assigned to you, Today and Sales). Next to the staff kit sheet at `/admin/kit/staff`, and
 * like it a route only in `next dev` and in builds with `LAX_STAFF_KIT_PAGES=1` (the file is
 * `page.kit.tsx`); a deploy build contains no such page.
 */
export default async function AdminHomeKitPage() {
  const work = await resolveHomeWorkSheet();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Home"
        description="The KPI band and charts, then the work sections, for each role, in every state, from fixtures."
      />
      <section aria-labelledby="home-kit-charts" className="flex flex-col gap-3">
        <h2 id="home-kit-charts" className="m-0 font-staff-display text-staff-xl font-semibold">
          KPI band and charts
        </h2>
        <HomeChartsKitSheet Link={HomePageLink} StateLink={HomeStateLink} />
      </section>
      <section aria-labelledby="home-kit-work" className="flex flex-col gap-3">
        <h2 id="home-kit-work" className="m-0 font-staff-display text-staff-xl font-semibold">
          Work sections
        </h2>
        <HomeWorkKitSheet sheet={work} Link={HomePageLink} StateLink={HomeStateLink} />
      </section>
    </div>
  );
}
