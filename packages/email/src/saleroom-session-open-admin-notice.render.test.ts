import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

describe("saleroom-session-open-admin-notice", () => {
  it("says the room session is open, what it blocks, and links to the console", async () => {
    const rendered = await renderEmail("saleroom-session-open-admin-notice", {
      recipientFirstName: "Sam",
      saleTitle: "Winter Sale",
      idleHours: 3,
      saleEndDisplay: "Wed 2 Dec, 17:00 GMT",
      sessionStatus: "live",
      consoleUrl: "https://lax.bid/admin/saleroom/abc",
    });
    expect(rendered.subject).toBe("This room session is still open: Winter Sale");
    expect(rendered.text).toContain("Nothing has happened in the room for 3 hours");
    expect(rendered.text).toContain("Lots still open will not close on their timer");
    expect(rendered.html).toContain("https://lax.bid/admin/saleroom/abc");
  });
});
