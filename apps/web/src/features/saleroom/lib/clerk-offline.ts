import type { SaleroomConnectionStatus } from "@/features/saleroom/types/staff-saleroom.vm";
import { createContext, useContext } from "react";

/**
 * True while the clerk console cannot hear the room: the live feed is down or reconnecting, or
 * the browser is offline. Provided by the console to every control that sends a command, which
 * disables itself rather than act on a price or lot the clerk may no longer see.
 */
export const ClerkOfflineContext = createContext(false);

export function useClerkOffline(): boolean {
  return useContext(ClerkOfflineContext);
}

export function isClerkOffline(
  connectionStatus: SaleroomConnectionStatus,
  browserOnline: boolean,
): boolean {
  return connectionStatus !== "connected" || !browserOnline;
}
