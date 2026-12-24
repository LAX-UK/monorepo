import type { AdminLaxAuctionsRecording } from "@/lib/data/http/admin-users.types";

type Input = {
  /** The viewer can open Clients (`client.read` or `platform.admin.full`). */
  canView: boolean;
  /** Staff accounts are refused at LAX Auctions, so their page never shows the facts. */
  isStaff: boolean;
  /** Null when the recording state could not be read: nothing is claimed either way. */
  recording: AdminLaxAuctionsRecording | null;
  joinedAt: string | null;
  firstSignedInAt: string | null;
  lastSignedInAt: string | null;
};

/**
 * What a client's page says about LAX Auctions.
 *
 * - `signed_in`: they have signed in there, whether the account joined there or is an older one.
 * - `joined_not_finished`: the account was created there but no sign-in has completed.
 * - `none`: nothing recorded since recording started. Also what a person whose record was folded
 *   into another account (a merge) shows, because the retired row is deleted.
 */
export type ClientLaxAuctionsView =
  | { visible: false }
  | {
      visible: true;
      /** ISO instant recording started: the "Recorded from" date. */
      recordedFrom: string;
      /** The account was created during a LAX Auctions sign-in: the header says so. */
      joinedVia: boolean;
      state: "signed_in" | "joined_not_finished" | "none";
      firstSignedInAt: string | null;
      lastSignedInAt: string | null;
    };

export const HIDDEN_CLIENT_LAX_AUCTIONS: ClientLaxAuctionsView = { visible: false };

/**
 * Nothing LAX Auctions shows before the start date is set, for staff accounts, for a viewer who
 * cannot open Clients, or when the start date could not be read. An empty record after the start
 * date reads "no sign-in", never before-start "never".
 */
export function buildClientLaxAuctionsView(input: Input): ClientLaxAuctionsView {
  if (!input.canView || input.isStaff) return HIDDEN_CLIENT_LAX_AUCTIONS;
  if (!input.recording?.started) return HIDDEN_CLIENT_LAX_AUCTIONS;

  const joinedVia = input.joinedAt != null;
  const first = input.firstSignedInAt;
  // First and last are stored together; tolerate a stray first alone by reading it as both.
  const last = first ? (input.lastSignedInAt ?? first) : null;
  const state = first ? "signed_in" : joinedVia ? "joined_not_finished" : "none";

  return {
    visible: true,
    recordedFrom: input.recording.recordedFrom,
    joinedVia,
    state,
    firstSignedInAt: first,
    lastSignedInAt: last,
  };
}
