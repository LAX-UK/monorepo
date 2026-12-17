import type { TelephoneBidBookingStatus } from "@auction/types";
import { defineStatusMap } from "@auction/ui/lax/status-badge";
import { telephoneBookingStatusLabel } from "./telephone-booking-types";

const STATUSES: readonly TelephoneBidBookingStatus[] = [
  "requested",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
];

/** A telephone booking's status for `MappedStatusBadge`: the same words, neutral (was a secondary badge). */
export const presentTelephoneBookingStatus = defineStatusMap<TelephoneBidBookingStatus>(
  Object.fromEntries(
    STATUSES.map((status) => [
      status,
      { label: telephoneBookingStatusLabel(status), tone: "neutral" },
    ]),
  ) as Record<TelephoneBidBookingStatus, { label: string; tone: "neutral" }>,
);
