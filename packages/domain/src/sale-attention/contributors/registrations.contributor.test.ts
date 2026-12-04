import { describe, expect, it } from "vitest";
import type {
  SaleAttentionRegistrationSignal,
  SaleAttentionSignals,
} from "../sale-attention-types.js";
import { registrationsContributor } from "./registrations.contributor.js";

const registration = (
  overrides: Partial<SaleAttentionRegistrationSignal> = {},
): SaleAttentionRegistrationSignal => ({
  id: "reg-1",
  status: "approved",
  paddleNumber: 147,
  checkedInAt: null,
  kycStatus: "approved",
  ...overrides,
});

const signals = (registrations: SaleAttentionRegistrationSignal[]): SaleAttentionSignals =>
  ({ registrations, pendingRegistrationCount: 0 }) as unknown as SaleAttentionSignals;

describe("registrationsContributor", () => {
  it("raises nothing when every approved bidder holds a paddle", () => {
    expect(registrationsContributor.evaluate(signals([registration()]))).toEqual([]);
  });

  it("flags approved bidders with no paddle as a data check, below the urgent items", () => {
    const items = registrationsContributor.evaluate(
      signals([
        registration({ id: "a", paddleNumber: null }),
        registration({ id: "b", paddleNumber: null }),
        registration({ id: "c" }),
        registration({ id: "d", status: "pending", paddleNumber: null }),
      ]),
    );

    const noPaddle = items.find((item) => item.kind === "awaiting_paddle");
    expect(noPaddle).toMatchObject({ count: 2, severity: "medium", category: "Bidders" });
    expect(noPaddle?.target).toEqual({ tab: "registrations" });
  });
});
