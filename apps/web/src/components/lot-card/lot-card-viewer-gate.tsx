"use client";

import { useViewerMayTakePart } from "@/lib/auth/use-viewer-may-take-part";
import type { ReactNode } from "react";

/**
 * A bid action on a page with no viewer read of its own (cached), drawn only for a viewer the app
 * session says may take part (`useViewerMayTakePart`): staff never see one, and none is drawn
 * while the session is being read.
 */
export function LotCardViewerGate({ children }: { children: ReactNode }) {
  return useViewerMayTakePart() === true ? children : null;
}
