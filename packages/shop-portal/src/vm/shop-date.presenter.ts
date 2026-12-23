import { LONDON_TIME_ZONE, formatDate, formatTimeWithZone } from "@auction/datetime";

/** "12 Nov 2026". */
export function formatShopDate(iso: string): string {
  return formatDate(new Date(iso), LONDON_TIME_ZONE);
}

/**
 * "12 Nov 2026, 14:05 GMT" ("BST" in summer): a time someone acts on or reads back, so it names
 * the zone, as the invoice card's `formatWhen` line on the same page does (CSW-96).
 */
export function formatShopDateTime(iso: string): string {
  const date = new Date(iso);
  return `${formatDate(date, LONDON_TIME_ZONE)}, ${formatTimeWithZone(date, LONDON_TIME_ZONE)}`;
}
