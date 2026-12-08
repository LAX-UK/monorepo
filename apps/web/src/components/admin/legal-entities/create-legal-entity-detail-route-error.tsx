"use client";

import { createAdminRouteError } from "@/components/admin/create-admin-segment-route-error";

/** Factory for legal entity detail route error boundaries. */
export const createLegalEntityDetailRouteError = () =>
  createAdminRouteError({ label: "Legal entities" });
