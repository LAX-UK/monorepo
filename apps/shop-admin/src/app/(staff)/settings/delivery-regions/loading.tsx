import { DELIVERY_REGIONS_COPY } from "@/lib/delivery-regions";
import { SectionsPageSkeleton } from "@auction/staff-ui";

/**
 * The two section cards while they load: the regions table with the note under it, then the
 * countries not delivered to with their edit action.
 */
export default function DeliveryRegionsLoading() {
  return (
    <SectionsPageSkeleton
      title={DELIVERY_REGIONS_COPY.title}
      description={DELIVERY_REGIONS_COPY.description}
      sections={[
        {
          title: DELIVERY_REGIONS_COPY.regionsTitle,
          description: DELIVERY_REGIONS_COPY.regionsDescription,
          body: "table",
          rows: 5,
          footnote: DELIVERY_REGIONS_COPY.regionsFootnote,
          stackBelowMd: true,
        },
        {
          title: DELIVERY_REGIONS_COPY.notDeliveredTitle,
          description: DELIVERY_REGIONS_COPY.notDeliveredDescription,
          body: "facts",
          rows: 1,
          action: true,
        },
      ]}
    />
  );
}
