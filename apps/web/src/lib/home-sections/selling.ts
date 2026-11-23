import type { HomeSelling } from "@/lib/home-sections/types";
import { LONDON_TIME_ZONE, formatDate, toDate } from "@auction/datetime";
import type { HomeSellingImages, HomeSellingSource } from "@auction/domain";
import type { Sale } from "@auction/types";

/** The line under the pictures, saying where they come from when it is not obvious. */
const CAPTION: Record<HomeSellingSource, string | null> = {
  sold: null,
  comingUp: "Coming up at LAX Bid",
  staff: null,
  placeholder: null,
};

/** The sale whose consignment deadline is next, ignoring deadlines already past. */
function nextDeadline(sales: readonly Sale[], now: Date): { sale: Sale; deadline: Date } | null {
  const open = sales
    .flatMap((sale) => {
      const deadline = toDate(sale.consignmentDeadline);
      return deadline && deadline.getTime() > now.getTime() ? [{ sale, deadline }] : [];
    })
    .sort((a, b) => a.deadline.getTime() - b.deadline.getTime());
  return open[0] ?? null;
}

/**
 * The selling band always shows; it carries the next consignment deadline when staff set one.
 * The pictures were already chosen (see `resolveHomeSellingImages`).
 */
export function buildSelling(input: {
  scheduledSales: readonly Sale[];
  images: HomeSellingImages;
  now: Date;
}): HomeSelling {
  const next = nextDeadline(input.scheduledSales, input.now);
  return {
    deadlineNote: next
      ? `Consignments for ${next.sale.title} close ${formatDate(next.deadline, LONDON_TIME_ZONE)}`
      : null,
    imageUrls: input.images.imageUrls,
    source: input.images.source,
    caption: CAPTION[input.images.source],
  };
}
