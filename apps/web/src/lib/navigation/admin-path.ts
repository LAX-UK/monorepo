export const ADMIN_HOME_PATH = "/admin";
export const ADMIN_WORKS_PATH = "/admin/works";

/** The queries that belong to the Works screen: on Home they redirect there, with the query kept. */
export const WORKS_QUERY_KEYS = ["item", "area", "assignment", "period"] as const;

export function isAdminPath(pathname: string | null | undefined): pathname is string {
  return pathname === ADMIN_HOME_PATH || Boolean(pathname?.startsWith(`${ADMIN_HOME_PATH}/`));
}
