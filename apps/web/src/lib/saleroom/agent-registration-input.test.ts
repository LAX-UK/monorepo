import {
  AGENT_REGISTRATION_ERRORS,
  bidLimitForApi,
  validateAgentRegistration,
} from "@/lib/saleroom/agent-registration-input";
import { describe, expect, it } from "vitest";

describe("validateAgentRegistration", () => {
  it("accepts an account with no limit", () => {
    expect(validateAgentRegistration({ entityId: "le-1", bidLimit: "  " })).toEqual({
      ok: true,
      entityId: "le-1",
      bidLimitPence: null,
    });
  });

  it.each([
    ["50000", 5_000_000],
    ["50,000.50", 5_000_050],
    ["£1,250", 125_000],
  ])("reads %s as %i pence", (bidLimit, pence) => {
    expect(validateAgentRegistration({ entityId: "le-1", bidLimit })).toEqual({
      ok: true,
      entityId: "le-1",
      bidLimitPence: pence,
    });
  });

  it("reports a missing account and a bad limit together", () => {
    expect(validateAgentRegistration({ entityId: "", bidLimit: "lots" })).toEqual({
      ok: false,
      errors: {
        entityId: AGENT_REGISTRATION_ERRORS.entityMissing,
        bidLimit: AGENT_REGISTRATION_ERRORS.bidLimitInvalid,
      },
    });
  });

  it.each([
    ["10.001", AGENT_REGISTRATION_ERRORS.bidLimitTooPrecise],
    ["0", AGENT_REGISTRATION_ERRORS.bidLimitNotPositive],
    ["-5", AGENT_REGISTRATION_ERRORS.bidLimitInvalid],
    ["1e5", AGENT_REGISTRATION_ERRORS.bidLimitInvalid],
  ])("never drops an invalid limit (%s) silently", (bidLimit, message) => {
    expect(validateAgentRegistration({ entityId: "le-1", bidLimit })).toEqual({
      ok: false,
      errors: { bidLimit: message },
    });
  });
});

describe("bidLimitForApi", () => {
  it("converts whole pence to the API's major units at the edge", () => {
    expect(bidLimitForApi(5_000_050)).toBe(50000.5);
  });
});
