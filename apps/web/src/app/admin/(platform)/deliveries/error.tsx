"use client";

import { createAdminRouteError } from "@/components/admin/create-admin-segment-route-error";
import { DELIVERIES_COPY } from "@/lib/admin/deliveries/deliveries-copy";

export default createAdminRouteError({ label: DELIVERIES_COPY.title });
