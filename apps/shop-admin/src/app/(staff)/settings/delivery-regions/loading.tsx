import { SectionsPageSkeleton } from "@auction/staff-ui";

/** The two section cards while they load: the regions table, then the countries not delivered to. */
export default function DeliveryRegionsLoading() {
  return (
    <SectionsPageSkeleton
      title="Delivery regions"
      description="Where LAX delivers, how long it takes and what it costs. Changes apply to new quotes at once."
      sections={[
        { title: "Regions", rows: 5, body: "rows", description: true },
        { title: "Not delivered to", rows: 1, body: "form", description: true },
      ]}
    />
  );
}
