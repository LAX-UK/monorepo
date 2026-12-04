import type { INotificationPreferenceReader } from "@auction/persistence/interfaces";
import {
  defaultNotificationPreference,
  emailPreferenceKey,
  inAppPreferenceKey,
  pushPreferenceKey,
} from "@auction/persistence/lib";
import { describe, expect, it } from "vitest";
import type {
  INotificationChannel,
  NotificationChannelKind,
  NotificationPayload,
} from "./interfaces/notification-channel.js";
import { NotificationDispatcher } from "./notification.dispatcher.js";

class SpyChannel implements INotificationChannel {
  sent = 0;
  constructor(readonly channelKind: NotificationChannelKind) {}
  supports() {
    return true;
  }
  async send() {
    this.sent += 1;
  }
}

const preference = {
  ...defaultNotificationPreference("u1"),
  quietStart: "22:00",
  quietEnd: "07:00",
  endingSoonPush: true,
};

/** Preferences read through the real type-to-switch table, as the repository does. */
const prefs: INotificationPreferenceReader = {
  async getForUser() {
    return preference;
  },
  async isChannelEnabled(_userId, type, channel) {
    const key =
      channel === "email"
        ? emailPreferenceKey(type)
        : channel === "push"
          ? pushPreferenceKey(type)
          : channel === "in_app"
            ? inAppPreferenceKey(type)
            : null;
    return key ? preference[key] === true : true;
  },
};

function inQuietHours() {
  const email = new SpyChannel("email");
  const push = new SpyChannel("push");
  const inApp = new SpyChannel("in_app");
  const dispatcher = new NotificationDispatcher([email, push, inApp], prefs, {
    isQuietTime: () => true,
  });
  return { email, push, inApp, dispatcher };
}

const notice = (type: string): NotificationPayload => ({
  type,
  legalEntityId: null,
  title: "Title",
  message: "Message",
  lotId: "lot-1",
});

describe("quiet hours", () => {
  it.each([
    "outbid",
    "lot_won",
    "payment_due",
    "payment_reminder",
    "buyer_default_notice",
    "lot_ending_soon",
  ])("never hold back the %s email", async (type) => {
    const { email, dispatcher } = inQuietHours();
    await dispatcher.dispatchStrict("u1", notice(type));
    expect(email.sent).toBe(1);
  });

  it.each(["outbid", "lot_won"])("sends the %s push straight away", async (type) => {
    const { push, dispatcher } = inQuietHours();
    await dispatcher.dispatchStrict("u1", notice(type));
    expect(push.sent).toBe(1);
  });

  it("skips a push that can wait, and still writes the in-app notice and sends the email", async () => {
    const { email, push, inApp, dispatcher } = inQuietHours();
    await dispatcher.dispatchStrict("u1", notice("lot_ending_soon"));
    expect(push.sent).toBe(0);
    expect(email.sent).toBe(1);
    expect(inApp.sent).toBe(1);
  });
});

describe("default preferences", () => {
  it("send the outbid email to someone who never changed a switch", () => {
    const fresh = defaultNotificationPreference("new-user");
    expect(fresh.outbidEmail).toBe(true);
    expect(fresh.wonEmail).toBe(true);
    expect(emailPreferenceKey("outbid")).toBe("outbidEmail");
  });
});
