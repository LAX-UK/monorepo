import { SALE_FORMAT_STAFF_WORDS } from "@auction/domain/sale-staff-words";
import type { SaleDeliveryMode } from "@auction/types";
import type { StatusBadgeTone } from "@auction/ui/lax/status-badge";
import { Laptop, type LucideIcon, MapPin, MonitorSmartphone } from "lucide-react";

/**
 * Delivery mode → staff label, tone and kind icon. A mode is a kind, not a state, so every mode
 * shares one calm tone and is told apart by its icon (passed to `StatusBadge` as `icon`).
 */
export type DeliveryModePresentation = {
  label: string;
  tone: StatusBadgeTone;
  icon: LucideIcon;
};

export const DELIVERY_MODE_REGISTRY: Record<SaleDeliveryMode, DeliveryModePresentation> = {
  online: { label: SALE_FORMAT_STAFF_WORDS.online.staff, tone: "neutral", icon: Laptop },
  onsite: { label: SALE_FORMAT_STAFF_WORDS.onsite.staff, tone: "neutral", icon: MapPin },
  hybrid: {
    label: SALE_FORMAT_STAFF_WORDS.hybrid.staff,
    tone: "neutral",
    icon: MonitorSmartphone,
  },
};

export function deliveryModeShortLabel(mode: SaleDeliveryMode): string {
  return DELIVERY_MODE_REGISTRY[mode].label;
}
