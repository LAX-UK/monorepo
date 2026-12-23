import type { TelephoneBidBookingStatus } from "@auction/types";
import { type StatusPresentation, defineStatusMap } from "@auction/ui/lax/status-badge";
import { telephoneBookingStatusLabel } from "./telephone-booking-types";

const BOOKING_STATUS_PRESENTATION: Record<TelephoneBidBookingStatus, StatusPresentation> = {
  requested: { label: telephoneBookingStatusLabel("requested"), tone: "neutral" }, // awaiting: ring
  confirmed: { label: telephoneBookingStatusLabel("confirmed"), tone: "info" }, // dot
  in_progress: { label: telephoneBookingStatusLabel("in_progress"), tone: "live" }, // pulsing dot
  completed: { label: telephoneBookingStatusLabel("completed"), tone: "success" }, // check
  cancelled: { label: telephoneBookingStatusLabel("cancelled"), tone: "danger" }, // alert
};

/**
 * A telephone booking's status for `MappedStatusBadge`. The literal record is checked by the
 * compiler, so a status added to `TelephoneBidBookingStatus` fails to build until it is mapped here.
 */
export const presentTelephoneBookingStatus = defineStatusMap<TelephoneBidBookingStatus>(
  BOOKING_STATUS_PRESENTATION,
);

export type LinkedBidStatus = "winning" | "outbid";

/** A bid linked to a booking: winning is success, outbid needs attention (warning). */
export const presentLinkedBid = defineStatusMap<LinkedBidStatus>({
  winning: { label: "Winning", tone: "success" },
  outbid: { label: "Outbid", tone: "warning" },
});
