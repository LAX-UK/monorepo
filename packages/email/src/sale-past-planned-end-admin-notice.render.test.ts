import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

describe("sale-past-planned-end-admin-notice", () => {
  it("says the sale is past its end with lots open, and links to the console", async () => {
    const rendered = await renderEmail("sale-past-planned-end-admin-notice", {
      recipientFirstName: "Sam",
      saleTitle: "Winter Sale",
      openLots: 4,
      saleEndDisplay: "Wed 2 Dec, 17:00 GMT",
      consoleUrl: "https://lax.bid/admin/saleroom/abc",
    });
    expect(rendered.subject).toBe("Winter Sale is past its planned end with lots still open");
    expect(rendered.text).toContain("still has 4 open lots");
    expect(rendered.text).toContain("do not close lots on a timer");
    expect(rendered.html).toContain("https://lax.bid/admin/saleroom/abc");
  });
});
