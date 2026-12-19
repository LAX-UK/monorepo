import { FRAMING_BAND_CODES, framingBandLabel } from "@auction/shop-domain";
import { ListPageSkeleton } from "@auction/staff-ui";

/** The catalogue's frame while it loads, with its real title and columns, so nothing shifts. */
export default function FramingLoading() {
  return (
    <ListPageSkeleton
      title="Framing"
      columns={[
        "Option",
        "Lead time",
        ...FRAMING_BAND_CODES.map((band) => framingBandLabel(band)),
        "Status",
        "Used on",
      ]}
      views={false}
    />
  );
}
