import type { DashboardDensity } from "@/lib/preferences/density";

export const DASHBOARD_DENSITY_COOKIE =
  // biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
  (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_dashboard_density";

export function parseDashboardDensityCookie(raw: string | undefined): DashboardDensity | null {
  if (raw === "compact" || raw === "normal") return raw;
  return null;
}
