"use client";

import * as React from "react";
import type { StaffProductId } from "../shell/staff-products.js";

/** The product a staff surface belongs to, for its accent: navy for Bid, none for LAX Admin. */
export type StaffProductAccent = "bid" | "lax-admin";

/** The accent a staff tool carries: navy for Bid admin, none (ink) for LAX Admin. */
export function staffProductAccent(product: StaffProductId): StaffProductAccent {
  return product === "bid-admin" ? "bid" : "lax-admin";
}

const StaffProductContext = React.createContext<StaffProductAccent | undefined>(undefined);

/**
 * Names the product for everything below it, including layers portalled out of the shell
 * (the phone nav drawer, menus, dialogs, sheets), so the product accent reaches them too.
 * `StaffShell` provides it.
 */
export function StaffProductProvider({
  product,
  children,
}: {
  product: StaffProductAccent;
  children: React.ReactNode;
}) {
  return <StaffProductContext.Provider value={product}>{children}</StaffProductContext.Provider>;
}

/** The product the surrounding shell set, if any. */
export function useStaffProduct(): StaffProductAccent | undefined {
  return React.useContext(StaffProductContext);
}

export type StaffLayerAttributes = {
  "data-staff-ui": "";
  "data-staff-product"?: StaffProductAccent;
};

/**
 * Marks a portalled layer (menu, dialog, sheet, tooltip) as staff UI, so the kit's base styles
 * reach it, and with the shell's product, so its accent matches the page behind it.
 */
export function useStaffLayer(): StaffLayerAttributes {
  const product = useStaffProduct();
  return React.useMemo(
    () =>
      product ? { "data-staff-ui": "", "data-staff-product": product } : { "data-staff-ui": "" },
    [product],
  );
}
