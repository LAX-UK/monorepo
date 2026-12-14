import { formatInRoomDay } from "@/lib/lot-page/lot-page-dates";

/**
 * What an in-room-only sale's card says where an online lot shows its clock. One place decides it:
 * "In the room now" while the sale's room session is live or paused (the sale's `inRoomNow`, as the
 * cover reads it), else "In the room · Sat 12 Dec" with the day worded as the lot page words it.
 */
export function homeInRoomLine(input: {
  inRoomNow: boolean;
  /** ISO start of the lot's sale window; absent when not known. */
  startsAt: string | null;
  now: Date;
  timeZone: string;
}): string {
  if (input.inRoomNow) return "In the room now";
  const day = input.startsAt ? formatInRoomDay(input.startsAt, input.now, input.timeZone) : "";
  return day ? `In the room · ${day}` : "In the room";
}
