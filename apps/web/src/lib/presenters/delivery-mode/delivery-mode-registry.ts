import { SALE_FORMAT_STAFF_WORDS } from "@auction/domain/sale-staff-words";
import type { SaleDeliveryMode } from "@auction/types";
import type { DeliveryModeTagKey } from "@auction/ui/components/delivery-mode-pill";

export type DeliveryModePresentation = {
  label: string;
  mode: DeliveryModeTagKey;
};

export const DELIVERY_MODE_REGISTRY: Record<SaleDeliveryMode, DeliveryModePresentation> = {
  online: { label: SALE_FORMAT_STAFF_WORDS.online.staff, mode: "online" },
  onsite: { label: SALE_FORMAT_STAFF_WORDS.onsite.staff, mode: "onsite" },
  hybrid: { label: SALE_FORMAT_STAFF_WORDS.hybrid.staff, mode: "hybrid" },
};

export function deliveryModeShortLabel(mode: SaleDeliveryMode): string {
  return DELIVERY_MODE_REGISTRY[mode].label;
}
