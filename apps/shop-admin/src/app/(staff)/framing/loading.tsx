import { FRAMING_BAND_CODES, framingBandLabel } from "@auction/shop-domain";
import { ListPageSkeleton } from "@auction/staff-ui";

/**
 * The catalogue while it loads: a table with no toolbar, at the comfortable density the page
 * uses, under its title and description.
 */
export default function FramingLoading() {
  return (
    <ListPageSkeleton
      title="Framing"
      description="The framing options lax shop offers. Each edition chooses which of these to offer. Prices include VAT."
      columns={[
        "Option",
        "Lead time",
        ...FRAMING_BAND_CODES.map(framingBandLabel),
        "Status",
        "Used on",
      ]}
      toolbar={false}
      density="comfortable"
      views={false}
    />
  );
}
