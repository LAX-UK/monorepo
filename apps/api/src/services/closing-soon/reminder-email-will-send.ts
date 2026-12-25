import { WATCHED_LOT_REMINDER_NOTIFICATION } from "@auction/domain";
import type { INotificationChannel } from "../interfaces/notification-channel.js";
import type { NotificationDeliveryPolicy } from "../notification-delivery.policy.js";

/**
 * Whether the email of a watched-lot reminder would actually be delivered to this person. It asks
 * the dispatcher's own delivery rule (mute, channel support, the person's email switch) about the
 * reminder exactly as the reminder job sends it: type watchlist_reminder, about no account.
 */
export function reminderEmailWillSend(
  delivery: Pick<NotificationDeliveryPolicy, "wouldDeliver">,
  input: {
    userId: string;
    channel: Pick<INotificationChannel, "channelKind" | "supports">;
  },
): Promise<boolean> {
  return delivery.wouldDeliver(
    input.userId,
    { type: WATCHED_LOT_REMINDER_NOTIFICATION, legalEntityId: null },
    input.channel,
  );
}
