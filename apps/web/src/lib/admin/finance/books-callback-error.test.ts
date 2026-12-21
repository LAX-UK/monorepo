import { describe, expect, it } from "vitest";
import {
  BOOKS_CALLBACK_MESSAGES,
  booksCallbackErrorCode,
  booksCallbackErrorParam,
  booksCallbackNotice,
} from "./books-callback-error";

const base = { apiCode: null, stepUpRequired: false };

describe("booksCallbackErrorCode", () => {
  it("tells a stale sign-in apart from 'not allowed'", () => {
    expect(booksCallbackErrorCode({ ...base, status: 403, stepUpRequired: true })).toBe(
      "step_up_required",
    );
    expect(booksCallbackErrorCode({ ...base, status: 403 })).toBe("not_authorised");
    expect(booksCallbackErrorCode({ ...base, status: 401 })).toBe("not_authorised");
  });

  it.each([
    "invalid_state",
    "protected_organization",
    "authorisation_refused",
    "organisation_not_available",
  ])("passes the API's fixed code %s through", (apiCode) => {
    expect(booksCallbackErrorCode({ ...base, status: 400, apiCode })).toBe(apiCode);
  });

  it("never uses text the API sent that is not one of its fixed codes", () => {
    expect(
      booksCallbackErrorCode({ ...base, status: 400, apiCode: "invalid_grant: token 1000.abc" }),
    ).toBe("rejected");
    expect(booksCallbackErrorCode({ ...base, status: 500, apiCode: "invalid_state" })).toBe(
      "invalid_state",
    );
    expect(booksCallbackErrorCode({ ...base, status: 503 })).toBe("unavailable");
  });
});

describe("booksCallbackNotice", () => {
  it("answers success values and nothing for an absent or unknown value", () => {
    expect(booksCallbackNotice("connected")?.tone).toBe("success");
    expect(booksCallbackNotice("disconnected")?.tone).toBe("success");
    expect(booksCallbackNotice(undefined)).toBeNull();
    expect(booksCallbackNotice("whatever")).toBeNull();
  });

  it("shows our sentence for every error code, and a generic one for a crafted value", () => {
    for (const code of Object.keys(BOOKS_CALLBACK_MESSAGES)) {
      const notice = booksCallbackNotice(
        booksCallbackErrorParam(code as keyof typeof BOOKS_CALLBACK_MESSAGES),
      );
      expect(notice?.text).toBe(
        BOOKS_CALLBACK_MESSAGES[code as keyof typeof BOOKS_CALLBACK_MESSAGES],
      );
    }
    const crafted = booksCallbackNotice("error_<script>alert(1)</script>");
    expect(crafted?.text).toBe("Books could not be connected.");
  });
});
