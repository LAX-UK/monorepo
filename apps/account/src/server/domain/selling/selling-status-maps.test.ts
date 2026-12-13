import { describe, expect, it } from "vitest";
import {
  ARTWORK_SALE_STATUSES,
  REQUEST_OUTCOME_STATUSES,
  presentArtworkSale,
  presentRequestOutcome,
} from "./selling-status-maps";

const KIT_TONES = ["neutral", "info", "success", "warning", "danger"];

describe.each([
  ["request outcomes", REQUEST_OUTCOME_STATUSES, presentRequestOutcome],
  ["artwork sale states", ARTWORK_SALE_STATUSES, presentArtworkSale],
])("%s", (_name, table, present) => {
  it("gives every status a label and a kit tone", () => {
    for (const status of Object.keys(table)) {
      const { label, tone } = present(status);
      expect(label).toMatch(/^[A-Z]/);
      expect(KIT_TONES).toContain(tone);
    }
  });
});

it("keeps the words each status had", () => {
  expect(presentRequestOutcome("rejected")).toEqual({ label: "Declined", tone: "danger" });
  expect(presentArtworkSale("price_on_application")).toEqual({
    label: "Price on request",
    tone: "success",
    shape: "dot",
  });
});

it("draws on-sale states as in progress and ended states as done", () => {
  expect(presentArtworkSale("for_sale")).toMatchObject({ tone: "success", shape: "dot" });
  expect(presentArtworkSale("price_on_application")).toMatchObject({ shape: "dot" });
  expect(presentArtworkSale("sold")).toMatchObject({ tone: "neutral", shape: "check" });
  expect(presentRequestOutcome("cancelled")).toMatchObject({ label: "Withdrawn", shape: "check" });
});
