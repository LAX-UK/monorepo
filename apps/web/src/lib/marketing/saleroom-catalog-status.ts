import {
  type SaleroomCatalogStatus,
  saleroomCatalogFilterLabel,
} from "@/lib/marketing/marketing-status-filters";
import { parseSaleroomStatusFilter } from "@/lib/marketing/saleroom-status-filter";

export type { SaleroomCatalogStatus };

export const SALEROOM_CATALOG_STATUS_OPTIONS: ReadonlyArray<{
  label: string;
  value: SaleroomCatalogStatus;
}> = [
  { label: saleroomCatalogFilterLabel("all"), value: "all" },
  { label: saleroomCatalogFilterLabel("live"), value: "live" },
  { label: saleroomCatalogFilterLabel("upcoming"), value: "upcoming" },
  { label: saleroomCatalogFilterLabel("ended"), value: "ended" },
  { label: saleroomCatalogFilterLabel("withdrawn"), value: "withdrawn" },
];

/**
 * The options a sale offers. "Withdrawn" appears only when the sale has withdrawn lots, or when it
 * is the filter being viewed, so a shared link never loses its option.
 */
export function saleroomStatusOptions(withdrawnLotCount: number, active: SaleroomCatalogStatus) {
  return SALEROOM_CATALOG_STATUS_OPTIONS.filter(
    (option) => option.value !== "withdrawn" || withdrawnLotCount > 0 || active === "withdrawn",
  );
}

export function parseSaleroomCatalogStatus(raw: string | null | undefined): SaleroomCatalogStatus {
  return parseSaleroomStatusFilter(raw) ?? "all";
}

export function buildSaleroomStatusHref(
  basePath: string,
  value: SaleroomCatalogStatus,
  current: URLSearchParams,
): string {
  const next = new URLSearchParams(current);
  if (value === "all") {
    next.delete("status");
  } else {
    next.set("status", value);
  }
  next.delete("page");
  const qs = next.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function buildSaleroomClearStatusHref(basePath: string, current: URLSearchParams): string {
  return buildSaleroomStatusHref(basePath, "all", current);
}

export function saleroomStatusLabel(value: SaleroomCatalogStatus): string {
  return SALEROOM_CATALOG_STATUS_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function countActiveSaleroomStatusFilters(status: SaleroomCatalogStatus): number {
  return status === "all" ? 0 : 1;
}
