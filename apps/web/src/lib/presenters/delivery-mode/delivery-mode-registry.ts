import { SALE_FORMAT_STAFF_WORDS } from "@auction/domain/sale-staff-words";
import type { SaleDeliveryMode } from "@auction/types";
import { type StatusBadgeTone, defineStatusMap } from "@auction/ui/lax/status-badge";

/** Delivery mode → staff label + kit badge tone (online info, onsite warning, hybrid accepted). */
export type DeliveryModePresentation = {
  label: string;
  tone: StatusBadgeTone;
};

export const DELIVERY_MODE_REGISTRY: Record<SaleDeliveryMode, DeliveryModePresentation> = {
  online: { label: SALE_FORMAT_STAFF_WORDS.online.staff, tone: "info" },
  onsite: { label: SALE_FORMAT_STAFF_WORDS.onsite.staff, tone: "warning" },
  hybrid: { label: SALE_FORMAT_STAFF_WORDS.hybrid.staff, tone: "accepted" },
};

/** Status map for `MappedStatusBadge` (an unknown mode renders humanised, neutral). */
export const presentDeliveryMode = defineStatusMap<SaleDeliveryMode>(DELIVERY_MODE_REGISTRY);

export function deliveryModeShortLabel(mode: SaleDeliveryMode): string {
  return DELIVERY_MODE_REGISTRY[mode].label;
}
