"use client";

import { createAdminRouteError } from "@/components/admin/create-admin-segment-route-error";

/** The page that failed, by its nav label. Failures read "<label> could not load". */
export const createFinanceRouteError = (config: { label: string }) => createAdminRouteError(config);
