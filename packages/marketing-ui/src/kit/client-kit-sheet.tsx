"use client";

import { LaxDensityProvider } from "@auction/ui/lax/density";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { SheetChromeFooter, SheetChromeHeader, SheetChromeOverlays } from "./sheet-chrome.js";
import {
  SheetEmptyAndError,
  SheetFormErrors,
  SheetLoading,
  SheetNotices,
} from "./sheet-feedback.js";
import { SheetFilters } from "./sheet-filters.js";
import { SheetFormats } from "./sheet-formats.js";
import { SheetOverlays } from "./sheet-overlays.js";
import { SheetStatusMaps } from "./sheet-status-maps.js";
import { SheetSteps } from "./sheet-steps.js";

/**
 * The client patterns of the shared packages, beyond the LAX system primitives: notices, errors,
 * loading and empty states, status maps, filters, formats, steps, overlays and the public header
 * and footer. Drawn at the client density, each in its states. The host page owns the page title.
 */
export function ClientKitSheet() {
  return (
    <LaxDensityProvider density="client">
      <div {...laxDensityAttributes("client")} className="flex flex-col gap-6">
        <SheetNotices />
        <SheetFormErrors />
        <SheetLoading />
        <SheetEmptyAndError />
        <SheetStatusMaps />
        <SheetFilters />
        <SheetFormats />
        <SheetSteps />
        <SheetOverlays />
        <SheetChromeHeader />
        <SheetChromeOverlays />
        <SheetChromeFooter />
      </div>
    </LaxDensityProvider>
  );
}
