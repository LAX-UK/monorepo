import { notificationPreferenceLocked } from "@auction/domain";
import { emailHash } from "@auction/email";
import type { IEmailSuppressionRepository } from "@auction/persistence/interfaces";
import type { NotificationPreferenceInput } from "@auction/persistence/interfaces";
import type { INotificationPreferenceRepository } from "@auction/persistence/interfaces";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { emailPreferenceKey } from "@auction/persistence/lib";
import type { Env } from "../env.js";
import {
  type UnsubscribeTokenPayload,
  verifyUnsubscribeToken,
} from "../lib/email-unsubscribe-token.js";

/** The link does not verify, or names someone or something that is gone. */
export class InvalidUnsubscribeLinkError extends Error {
  constructor() {
    super("Invalid unsubscribe token");
    this.name = "InvalidUnsubscribeLinkError";
  }
}

/** The link belongs to an essential service message, which cannot be switched off from an email. */
export class EssentialEmailError extends Error {
  constructor() {
    super("This is an essential service email and cannot be switched off");
    this.name = "EssentialEmailError";
  }
}

/** Whether a token would switch off an essential email: the outbid and win emails stay on. */
export function unsubscribeTokenIsEssential(payload: UnsubscribeTokenPayload): boolean {
  if (payload.scope !== "type") return false;
  const key = emailPreferenceKey(payload.notificationType);
  return key !== null && notificationPreferenceLocked(key);
}

export class EmailUnsubscribeService {
  constructor(
    private readonly emailSuppressions: IEmailSuppressionRepository,
    private readonly env: Env,
    private readonly users: IUserRepository,
    private readonly notificationPreferences: INotificationPreferenceRepository,
  ) {}

  /** Applies the token's switch-off, idempotently, and returns what it covered. */
  async applyToken(token: string): Promise<UnsubscribeTokenPayload> {
    let payload: UnsubscribeTokenPayload;
    try {
      payload = verifyUnsubscribeToken(token, this.env.EMAIL_UNSUBSCRIBE_SECRET);
    } catch {
      throw new InvalidUnsubscribeLinkError();
    }
    const user = await this.users.findById(payload.userId);
    if (!user) throw new InvalidUnsubscribeLinkError();

    if (unsubscribeTokenIsEssential(payload)) throw new EssentialEmailError();

    if (payload.scope === "global") {
      await this.emailSuppressions.upsert(emailHash(user.email), "unsubscribe");
      return payload;
    }

    const key = emailPreferenceKey(payload.notificationType);
    if (!key) throw new InvalidUnsubscribeLinkError();
    await this.notificationPreferences.upsert(payload.userId, {
      [key]: false,
    } as Partial<NotificationPreferenceInput>);
    return payload;
  }
}
