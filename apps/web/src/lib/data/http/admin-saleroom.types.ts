import type { SaleroomDisplayOverlay } from "@auction/types";

export type AdminSaleroomSessionRow = {
  id: string;
  saleId: string;
  status: string;
  currentLotId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  clerkUserId: string | null;
  auctioneerUserId: string | null;
  createdAt: string;
  updatedAt: string;
  displayOverlay: SaleroomDisplayOverlay | null;
};

export type AdminSaleroomEventRow = {
  id: string;
  sessionId: string;
  kind: string;
  payload: Record<string, unknown>;
  actorUserId: string | null;
  occurredAt: string;
};

/**
 * A live or paused room session whose sale should have ended and where nothing has happened for
 * 2 hours or more. Staff are prompted to close it; the API never closes it.
 */
export type AdminSaleroomLeftOpen = {
  /** Whole hours since anything happened in the room. */
  idleHours: number;
  /** The sale's planned end (ISO), which has passed. */
  saleEndTime: string;
};

export type AdminSaleroomSessionSnapshot = {
  session: AdminSaleroomSessionRow | null;
  events: AdminSaleroomEventRow[];
  /** Null when the session is not left open (or the API predates the field). */
  leftOpen: AdminSaleroomLeftOpen | null;
};

export type AdminSaleroomSessionStatusRow = {
  saleId: string;
  status: "none" | "pending" | "live" | "paused" | "ended";
  currentLotId: string | null;
};
