"use client";

import { createCatalogListRouteError } from "@/components/admin/catalog/create-catalog-list-route-error";
import { DELIVERIES_COPY } from "@/lib/admin/deliveries/deliveries-copy";

export default createCatalogListRouteError({ label: DELIVERIES_COPY.title });
