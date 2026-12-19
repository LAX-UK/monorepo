import { FormPageSkeleton } from "@auction/staff-ui";

/** The two sections' frames while they load, so nothing shifts when the regions arrive. */
export default function DeliveryRegionsLoading() {
  return <FormPageSkeleton title="Delivery regions" sections={2} />;
}
