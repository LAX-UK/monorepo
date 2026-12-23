import {
  NO_STAFF_ROLES,
  type StaffRoles,
  type UserStaffRole,
  normalizeStaffRoles,
} from "@auction/types";

/**
 * Which areas of work a person's Works screen, its menu count and Home's "Assigned to you" cover.
 * One table, read by the API (which counts) and the web (which draws the screen), so the menu
 * badge, Home and Works can never count different sets.
 */

export type AttentionDomain = "Finance" | "Compliance" | "People" | "Catalog" | "Operations";

export const DASHBOARD_PROFILE_IDS = [
  "oversight",
  "auction_operations",
  "catalogue",
  "finance",
  "compliance",
  "service_fulfilment",
  "read_only",
] as const;
export type DashboardProfileId = (typeof DASHBOARD_PROFILE_IDS)[number];

/** The areas each profile works in, most senior role's profile first when merged. */
export const PROFILE_QUEUE_DOMAINS: Record<DashboardProfileId, readonly AttentionDomain[]> = {
  oversight: ["Finance", "Compliance", "Operations", "Catalog", "People"],
  auction_operations: ["Operations", "Catalog", "Finance"],
  catalogue: ["Catalog", "Operations", "People"],
  finance: ["Finance", "Compliance"],
  compliance: ["Compliance", "Finance", "People"],
  service_fulfilment: ["Operations", "People", "Catalog"],
  read_only: ["Finance", "Compliance", "Catalog", "Operations", "People"],
};

export const STAFF_ROLE_PROFILE: Record<UserStaffRole, DashboardProfileId> = {
  administrator: "oversight",
  sales_manager: "auction_operations",
  saleroom_clerk: "auction_operations",
  cataloguer: "catalogue",
  specialist: "catalogue",
  finance: "finance",
  compliance: "compliance",
  fulfilment: "service_fulfilment",
  client_services: "service_fulfilment",
  read_only: "read_only",
};

export const PROFILE_PRIORITY: readonly DashboardProfileId[] = [
  "oversight",
  "auction_operations",
  "finance",
  "compliance",
  "catalogue",
  "service_fulfilment",
  "read_only",
];

/** The profiles of every role in force, each once, most senior first. */
export function profilesForStaffRoles(staffRoles: StaffRoles | undefined): DashboardProfileId[] {
  const held = new Set(
    normalizeStaffRoles(staffRoles ?? NO_STAFF_ROLES).map((r) => STAFF_ROLE_PROFILE[r]),
  );
  return PROFILE_PRIORITY.filter((id) => held.has(id));
}

/** The areas of work for everyone a person's roles cover, each once. */
export function queueDomainsForStaffRoles(staffRoles: StaffRoles | undefined): AttentionDomain[] {
  const ids = profilesForStaffRoles(staffRoles);
  const profiles = ids.length > 0 ? ids : (["auction_operations"] as const);
  return [...new Set(profiles.flatMap((id) => PROFILE_QUEUE_DOMAINS[id]))];
}

const WORK_DOMAIN_AREA: Record<string, AttentionDomain> = {
  finance: "Finance",
  compliance: "Compliance",
  catalogue: "Catalog",
  saleroom: "Operations",
  fulfilment: "Operations",
  clients: "People",
};

/** Is a work item of this domain in the person's areas? A domain with no area is always shown. */
export function workDomainAllowed(domain: string, areas: readonly AttentionDomain[]): boolean {
  const area = WORK_DOMAIN_AREA[domain];
  return area === undefined || areas.includes(area);
}
