import { describe, expect, it } from "vitest";
import {
  SIGN_IN_CALLBACK_FALLBACK_MESSAGE,
  type SignInCallbackErrorReference,
  signInCallbackErrorMessage,
  signInCallbackErrorReference,
} from "./sign-in-callback-error.js";

const KNOWN: readonly Exclude<SignInCallbackErrorReference, "unknown">[] = [
  "access_denied",
  "invalid_state",
  "token_exchange_failed",
  "invalid_id_token",
  "missing_sid",
  "missing_refresh_token",
  "server_error",
  "temporarily_unavailable",
];

describe("signInCallbackErrorReference", () => {
  it("keeps a known reason as the support reference", () => {
    for (const reason of KNOWN) expect(signInCallbackErrorReference(reason)).toBe(reason);
  });

  it("never echoes an unknown, inherited, repeated or missing value", () => {
    for (const reason of ["<script>", "toString", "constructor", "", null, undefined]) {
      expect(signInCallbackErrorReference(reason)).toBe("unknown");
    }
    expect(signInCallbackErrorReference(["access_denied", "x"])).toBe("unknown");
  });
});

describe("signInCallbackErrorMessage (CSW-112)", () => {
  const all = [...KNOWN, "unknown" as const].map(signInCallbackErrorMessage);

  it("names LAX Account when the service is down, never LAX Identity", () => {
    expect(signInCallbackErrorMessage("server_error")).toBe(
      "LAX Account isn’t responding right now. Try again in a moment.",
    );
    expect(signInCallbackErrorMessage("temporarily_unavailable")).toBe(
      signInCallbackErrorMessage("server_error"),
    );
    for (const message of all) expect(message).not.toMatch(/LAX Identity/);
  });

  it("drops 'session' and protocol words", () => {
    for (const message of all) expect(message).not.toMatch(/session|token|exchange|\bsid\b/i);
  });

  it("follows the copy rules: no 'Please', curly apostrophes, a full stop", () => {
    for (const message of all) {
      expect(message).not.toMatch(/please/i);
      expect(message).not.toContain("'");
      expect(message).not.toMatch(/could not|did not|was not/);
      expect(message.endsWith(".")).toBe(true);
    }
  });

  it("gives an unknown failure the fallback sentence", () => {
    expect(signInCallbackErrorMessage("unknown")).toBe(SIGN_IN_CALLBACK_FALLBACK_MESSAGE);
    expect(SIGN_IN_CALLBACK_FALLBACK_MESSAGE).toBe("We couldn’t complete sign-in. Try again.");
  });
});
