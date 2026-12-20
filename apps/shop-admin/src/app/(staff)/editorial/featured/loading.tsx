import { HOME_COVER_COPY } from "@/lib/home-cover";
import {
  HOME_FEATURES_PAGE_COPY,
  HOME_FEATURE_SLOT_COPY,
  HOME_FEATURE_SLOT_ORDER,
  homeFeatureListDescription,
} from "@/lib/home-features";
import { SectionsPageSkeleton } from "@auction/staff-ui";

/**
 * The cover image card and the three featured lists while they load, drawn as the editors draw
 * them: plain bordered cards with their real titles and descriptions, a chip beside the cover's
 * title, the cover's picker and drop zone, and each list's rows with the add control and save
 * button under them.
 */
export default function FeaturedOnHomeLoading() {
  return (
    <SectionsPageSkeleton
      title={HOME_FEATURES_PAGE_COPY.title}
      description={HOME_FEATURES_PAGE_COPY.description}
      sections={[
        {
          variant: "plain",
          title: HOME_COVER_COPY.title,
          description: HOME_COVER_COPY.description,
          status: true,
          body: "picker",
        },
        ...HOME_FEATURE_SLOT_ORDER.map((slot) => ({
          variant: "plain" as const,
          title: HOME_FEATURE_SLOT_COPY[slot].title,
          description: homeFeatureListDescription(slot),
          body: "orderedList" as const,
          rows: slot === "featured_categories" ? [2, 2, 2] : [3, 3, 3],
          footer: true,
        })),
      ]}
    />
  );
}
