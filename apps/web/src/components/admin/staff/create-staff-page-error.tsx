"use client";

import { createAdminRouteError } from "@/components/admin/create-admin-segment-route-error";

/**
 * The error boundary for a whole staff page that is neither a list nor a record. The label is the
 * page's nav label ("Saleroom"); the title reads "Saleroom could not load".
 */
export const createStaffPageError = (config: { label: string }) => createAdminRouteError(config);
