import { registrationCopyFor } from "@/lib/saleroom/registration-copy";
import type { SaleDeliveryMode } from "@auction/types";

/** The approved bidder's paddle line, with the number set apart so it reads at a glance. */
export function PaddleLine({
  deliveryMode,
  paddle,
}: {
  deliveryMode?: SaleDeliveryMode | undefined;
  paddle: number;
}) {
  const { before, after } = registrationCopyFor(deliveryMode).paddleParts;
  return (
    <>
      {before}
      <strong className="font-semibold">{paddle}</strong>
      {after}
    </>
  );
}
