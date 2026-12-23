import type { SaleFormatExplainerViewModel } from "@/lib/sale-format-explainer";
import type { SaleTypePresentation } from "@/lib/sale-type-presentation";
import { Laptop, type LucideIcon, MapPin } from "lucide-react";

type IconName = SaleTypePresentation["iconName"] | SaleFormatExplainerViewModel["iconName"];

export function saleFormatIcon(iconName: IconName): LucideIcon {
  return iconName === "Laptop" ? Laptop : MapPin;
}

/**
 * The sale-format icon chip is neutral for every format: the icon and title already say which
 * format it is, and Bid's only accent is navy.
 */
export const SALE_FORMAT_ICON_TONE_CLASS = "bg-surface-container text-on-surface-variant";
