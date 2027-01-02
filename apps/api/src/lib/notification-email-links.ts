import {
  OPT_OUT_TYPES,
  type OptOutType,
  createUnsubscribeToken,
} from "./email-unsubscribe-token.js";

const OPT_OUTABLE: ReadonlySet<string> = new Set(OPT_OUT_TYPES);

/**
 * The unsubscribe address of one notification type (all optional mail for a type with no switch of
 * its own). One address serves the body link and the List-Unsubscribe header: a GET opens the
 * page, and a mail app's one-click POST (RFC 8058) unsubscribes.
 */
export function notificationUnsubscribeUrl(input: {
  webBaseUrl: string;
  secret: string;
  userId: string;
  type: string;
}): string {
  const { userId, type, secret } = input;
  const token = createUnsubscribeToken(
    OPT_OUTABLE.has(type)
      ? { scope: "type", userId, notificationType: type as OptOutType }
      : { scope: "global", userId },
    secret,
  );
  return `${input.webBaseUrl.replace(/\/$/, "")}/unsubscribe/one-click?t=${encodeURIComponent(token)}`;
}

/** Settings, Alerts: where email preferences are managed. */
export function notificationSettingsUrl(webBaseUrl: string): string {
  return `${webBaseUrl.replace(/\/$/, "")}/settings#alerts`;
}
