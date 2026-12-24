import { WATCHED_LOT_REMINDER_NOTIFICATION, notificationSilencedByMute } from "@auction/domain";
import type { INotificationPreferenceReader } from "@auction/persistence/interfaces";

/**
 * Whether the email of a watched-lot reminder will actually be sent to this person: their email
 * preference for the reminder type is on, and a mute on the account does not silence it. It asks
 * the same preference reader and the same mute rule the dispatcher uses for that notification
 * type, so the two never disagree about who is emailed.
 */
export async function reminderEmailWillSend(
  deps: {
    preferences: Pick<INotificationPreferenceReader, "isChannelEnabled">;
  },
  input: {
    userId: string;
    /** The account the alert is about (null for a watcher). */
    legalEntityId: string | null;
    mutedAccountIds: readonly string[];
  },
): Promise<boolean> {
  const silenced = notificationSilencedByMute(
    {
      type: WATCHED_LOT_REMINDER_NOTIFICATION,
      legalEntityId: input.legalEntityId,
    },
    input.mutedAccountIds,
  );
  if (silenced) return false;
  return deps.preferences.isChannelEnabled(
    input.userId,
    WATCHED_LOT_REMINDER_NOTIFICATION,
    "email",
  );
}
