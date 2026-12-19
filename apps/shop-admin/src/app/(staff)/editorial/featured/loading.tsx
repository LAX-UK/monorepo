import { HOME_FEATURE_SLOT_ORDER } from "@/lib/home-features";
import { FormPageSkeleton } from "@auction/staff-ui";

/** The cover and the three lists' frames while they load, with the real title, so nothing shifts. */
export default function FeaturedOnHomeLoading() {
  return (
    <FormPageSkeleton title="Featured on home" sections={1 + HOME_FEATURE_SLOT_ORDER.length} />
  );
}
