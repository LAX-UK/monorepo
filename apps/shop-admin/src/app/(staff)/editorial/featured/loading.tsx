import { HOME_COVER_COPY } from "@/lib/home-cover";
import { HOME_FEATURE_SLOT_COPY, HOME_FEATURE_SLOT_ORDER } from "@/lib/home-features";
import { SectionsPageSkeleton } from "@auction/staff-ui";

/**
 * The cover section and the three featured lists while they load: the page's title and
 * description, then a card for each with its real title, so nothing shifts.
 */
export default function FeaturedOnHomeLoading() {
  return (
    <SectionsPageSkeleton
      title="Featured on home"
      description="The cover image, prints, artists and categories the lax shop home features. The artists also lead on the lax art home. Each part is saved on its own and goes live at once."
      sections={[
        { title: HOME_COVER_COPY.title, rows: 3, body: "form", description: true },
        ...HOME_FEATURE_SLOT_ORDER.map((slot) => ({
          title: HOME_FEATURE_SLOT_COPY[slot].title,
          rows: 3,
          body: "list" as const,
          description: true,
        })),
      ]}
    />
  );
}
