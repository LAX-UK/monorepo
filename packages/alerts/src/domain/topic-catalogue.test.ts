import { describe, expect, it } from "vitest";
import { TOPIC_CATALOGUE } from "./topic-catalogue.js";

describe("topic catalogue consent text", () => {
  it("names Bid in plain lower case, the same text the page shows and the subscription stores", () => {
    expect(TOPIC_CATALOGUE["bid.new_sales"].consentText).toBe(
      "We'll email you when lax bid announces a new sale. At most one email a day. You can stop at any time.",
    );
  });
});
