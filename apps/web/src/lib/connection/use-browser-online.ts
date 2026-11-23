"use client";

import { useBrowserOnline as useKitBrowserOnline } from "@auction/marketing-ui/connectivity/use-browser-online";
import { BID_CONNECTIVITY_PROBE_PATH } from "./connectivity-probe-path";

/** Bid's reading of the shared offline check; the live views and the offline banner share one probe. */
export function useBrowserOnline(): boolean {
  return useKitBrowserOnline(BID_CONNECTIVITY_PROBE_PATH);
}
