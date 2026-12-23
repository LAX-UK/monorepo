import { FRAMING_COPY } from "@/lib/framing-catalogue-copy";
import { FRAMING_BAND_CODES, framingBandLabel } from "@auction/shop-domain";
import { ListPageSkeleton } from "@auction/staff-ui";

/**
 * The catalogue while it loads: under its title and description, a table with no toolbar at the
 * comfortable density the page uses, with the page's own column headers, widths and alignment,
 * its primary action and the note under it.
 */
export default function FramingLoading() {
  return (
    <ListPageSkeleton
      title={FRAMING_COPY.title}
      description={FRAMING_COPY.description}
      action={FRAMING_COPY.newOption}
      columns={[
        FRAMING_COPY.columns.option,
        { header: FRAMING_COPY.columns.leadTime, width: "168px", hideBelow: "lg" },
        ...FRAMING_BAND_CODES.map((band) => ({
          header: framingBandLabel(band),
          width: "132px",
          numeric: true,
        })),
        { header: FRAMING_COPY.columns.status, width: "112px" },
        { header: FRAMING_COPY.columns.usedOn, width: "120px", hideBelow: "xl" },
        { header: "Actions", width: "56px", headerHidden: true },
      ]}
      footnote={FRAMING_COPY.footnote}
      toolbar={false}
      density="comfortable"
    />
  );
}
