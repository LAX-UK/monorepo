import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { phoneNumber } from "better-auth/plugins";
import { readTrustedClientIp } from "./client-ip-headers.js";
import { maskPhoneE164 } from "./mask-phone-e164.js";
import {
  InvalidPhoneNumberError,
  PhoneVerificationRateLimitedError,
} from "./phone-number-errors.js";
import type { PhoneNumberStore } from "./ports/phone-number-store.js";
import type { SecurityNoticePublisher } from "./ports/security-notice.js";
import type { SmsSender } from "./ports/sms-sender.js";

export function buildPhoneNumberPlugin(options: {
  phoneNumberStore: PhoneNumberStore;
  phoneVerification?: SmsSender | undefined;
  securityNotices?: SecurityNoticePublisher | undefined;
}): ReturnType<typeof phoneNumber> {
  const { phoneNumberStore, phoneVerification, securityNotices } = options;

  return phoneNumber({
    requireVerification: true,
    sendOTP: async ({ phoneNumber: phoneE164 }, ctx) => {
      if (!phoneVerification?.isConfigured()) {
        throw new APIError("SERVICE_UNAVAILABLE", {
          message: "Phone verification is not configured",
        });
      }
      const ipAddress = readTrustedClientIp(ctx?.request?.headers);
      try {
        await phoneVerification.sendOtp(phoneE164, { ipAddress });
        await phoneNumberStore.purgeExpiredVerifications();
      } catch (error) {
        if (error instanceof InvalidPhoneNumberError) {
          throw new APIError("BAD_REQUEST", { message: "Invalid phone number" });
        }
        if (error instanceof PhoneVerificationRateLimitedError) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many verification attempts. Try again shortly.",
          });
        }
        console.error("[auth.phoneNumber] sendOTP failed", {
          phoneE164: maskPhoneE164(phoneE164),
          error: error instanceof Error ? error.message : String(error),
        });
        throw new APIError("INTERNAL_SERVER_ERROR", {
          message: "Could not send verification code",
        });
      }
    },
    verifyOTP: async ({ phoneNumber: phoneE164, code }) => {
      if (!phoneVerification?.isConfigured()) {
        throw new APIError("SERVICE_UNAVAILABLE", {
          message: "Phone verification is not configured",
        });
      }
      try {
        const result = await phoneVerification.checkOtp(phoneE164, code);
        return result.valid;
      } catch (error) {
        if (error instanceof PhoneVerificationRateLimitedError) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many verification attempts. Try again shortly.",
          });
        }
        console.error("[auth.phoneNumber] verifyOTP failed", {
          phoneE164: maskPhoneE164(phoneE164),
          error: error instanceof Error ? error.message : String(error),
        });
        return false;
      }
    },
    callbackOnVerification: async ({ phoneNumber: phoneE164, user: authUser }, ctx) => {
      void securityNotices?.notify({
        kind: "phone_verified",
        userId: authUser.id,
        at: new Date(),
        phone: phoneE164,
        userAgent: ctx?.request?.headers.get("user-agent") ?? null,
      });
    },
  });
}

export type AuthDatabase = NonNullable<BetterAuthOptions["database"]>;
