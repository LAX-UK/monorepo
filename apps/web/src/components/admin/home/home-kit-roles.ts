import type { UserStaffRole } from "@auction/types";

/** The roles the Home kit sheets draw, each with what it shows. */

export type HomeKitRole = {
  id: string;
  title: string;
  description: string;
  roles: readonly UserStaffRole[];
  /** The clerk's evening: tonight, after the first lots have closed. */
  tonight?: boolean;
};

export const HOME_KIT_ROLES: readonly HomeKitRole[] = [
  {
    id: "finance",
    title: "Finance",
    description: "Money tiles and the three money charts.",
    roles: ["finance"],
  },
  {
    id: "sales-manager",
    title: "Sales manager without finance access",
    description:
      "Counts and rates instead of money; Sales performance is absent, so the row shows the remaining charts.",
    roles: ["sales_manager"],
  },
  {
    id: "read-only",
    title: "Read-only",
    description: "The house at a glance, marked View only. No money without finance access.",
    roles: ["read_only"],
  },
  {
    id: "administrator",
    title: "Administrator",
    description:
      "Hammer, sell-through, unpaid and payouts, with the department filter and By sale.",
    roles: ["administrator"],
  },
  {
    id: "clerk",
    title: "Saleroom clerk",
    description: "Tonight only: no period switch, no money.",
    roles: ["saleroom_clerk"],
    tonight: true,
  },
  {
    id: "specialist",
    title: "Specialist",
    description: "Their department's queues, assigned work and the quiet live line.",
    roles: ["specialist"],
  },
  {
    id: "client-services",
    title: "Client services",
    description: "Messages and enquiries first; no money, no sale actions.",
    roles: ["client_services"],
  },
  {
    id: "fulfilment",
    title: "Fulfilment",
    description: "Lots to fulfil, collections and deliveries.",
    roles: ["fulfilment"],
  },
  {
    id: "compliance",
    title: "Compliance",
    description: "Legal deadlines in red, then screenings and source of funds.",
    roles: ["compliance"],
  },
  {
    id: "sales-manager-finance",
    title: "Sales manager and finance",
    description: "Two roles: the union of what each one's Home shows, each block once.",
    roles: ["sales_manager", "finance"],
  },
];
