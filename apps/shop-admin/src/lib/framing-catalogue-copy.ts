/** The Framing page's own words, shared by the page, its table and its loading route. */
export const FRAMING_COPY = {
  title: "Framing",
  description:
    "The framing options lax shop offers. Each edition chooses which of these to offer. Prices include VAT.",
  newOption: "New framing option",
  /** Column headers; the size bands' headers come from `framingBandLabel`. */
  columns: {
    option: "Option",
    leadTime: "Lead time",
    status: "Status",
    usedOn: "Used on",
  },
  footnote:
    "Larger than 80 × 100 cm: framing is quoted. Lead times are working days, added to the delivery or collection date.",
} as const;
