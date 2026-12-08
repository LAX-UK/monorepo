"use client";

import { createAdminRouteError } from "@/components/admin/create-admin-segment-route-error";

/** The page that failed, by its nav label. Failures read "<label> could not load". */
export const createCatalogListRouteError = (config: { label: string }) =>
  createAdminRouteError(config);
