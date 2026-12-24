import {
  notificationIgnoresQuietHours,
  notificationIsMutable,
  notificationSilencedByMute,
} from "@auction/domain";
import type {
  INotificationAccountMuteReader,
  INotificationPreferenceReader,
} from "@auction/persistence/interfaces";
import type {
  INotificationChannel,
  NotificationChannelKind,
  NotificationPayload,
} from "./interfaces/notification-channel.js";

/**
 * The one rule for whether a notification reaches a person on a channel: a mute on the account
 * silences informational notices, the channel must support the type, and the person's switch for
 * that channel must be on. The dispatcher delivers by it, and anything that has to predict a
 * delivery (such as the closing-soon email deciding whether a reminder's email will go out) asks
 * it, so the two cannot disagree.
 */
export class NotificationDeliveryPolicy {
  constructor(
    private readonly preferences: Pick<INotificationPreferenceReader, "isChannelEnabled">,
    /** Organisations the recipient muted get no delivery on any channel. */
    private readonly mutes: INotificationAccountMuteReader | null = null,
  ) {}

  /** Informational notices about a muted account are silenced; required notices never are. */
  async isSilencedByMute(
    userId: string,
    payload: Pick<NotificationPayload, "type" | "legalEntityId">,
  ): Promise<boolean> {
    if (!this.mutes || payload.legalEntityId == null || !notificationIsMutable(payload.type)) {
      return false;
    }
    return notificationSilencedByMute(payload, await this.mutes.listMutedAccountIds(userId));
  }

  /**
   * Whether this notification would be delivered on this channel. `quiet` is the recipient's
   * quiet-hours state: it holds back push and WhatsApp alerts but never email or in-app.
   */
  async wouldDeliver(
    userId: string,
    payload: Pick<NotificationPayload, "type" | "legalEntityId">,
    channel: Pick<INotificationChannel, "channelKind" | "supports">,
    quiet = false,
  ): Promise<boolean> {
    if (await this.isSilencedByMute(userId, payload)) return false;
    return this.channelWouldDeliver(userId, payload.type, channel, quiet);
  }

  /** The channel half of the rule, for a caller that has already checked the mute once per notice. */
  async channelWouldDeliver(
    userId: string,
    type: string,
    channel: Pick<INotificationChannel, "channelKind" | "supports">,
    quiet = false,
  ): Promise<boolean> {
    if (!channel.supports(type)) return false;
    const kind = channel.channelKind;
    if (kind === "in_app") {
      return this.preferences.isChannelEnabled(userId, type, "in_app");
    }
    // Quiet hours never hold back email. They skip push and WhatsApp alerts, except the ones that
    // protect a bid or a payment or cannot wait.
    if (quiet && kind !== "email" && !notificationIgnoresQuietHours(type)) return false;
    return this.preferences.isChannelEnabled(userId, type, kind as NotificationChannelKind);
  }
}
