import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { inRoomSaleSkipReason, withInRoomSale } from "./helpers/in-room-sale";

/**
 * An in-room-only lot, before its sale, on the lot template: the badge says the sale is in the
 * room and when, the clock counts to the sale, the one thing to do is to sign in (no web bid, no
 * "Bid" button), the viewing and saleroom card is there, and there is no room strip yet.
 *
 * The harness cannot drive the room (live, paused, sold, not sold, lots away): those are covered
 * by the unit and component tests of `buildLotPageView`, `buildRoomStrip`, `LotRoomStrip` and the
 * lot page's live provider. The absentee and telephone buttons need a registered, verified buyer
 * and are covered by `lot-in-room-entry.test.tsx`.
 */
test.describe("in-room lot before its sale @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(inRoomSaleSkipReason !== null, inRoomSaleSkipReason ?? "");

  test("an in-room lot shows the room's state, the viewing and no web bid", async ({ page }) => {
    test.setTimeout(120_000);
    await withInRoomSale(async (sale) => {
      const lot = sale.lots[0];
      if (!lot) throw new Error("the in-room sale has no lots");
      await page.goto(lot.path, { waitUntil: "domcontentloaded" });

      await test.step("the badge says it is bid on in the room, with the day", async () => {
        await expect(page.getByText(/^In the room · /)).toBeVisible({ timeout: 30_000 });
      });

      await test.step("the price box counts to the sale and says how to take part", async () => {
        const box = page.getByRole("region", { name: "Price and bidding" });
        await expect(box.getByText(/Sale starts/)).toBeVisible({ timeout: 30_000 });
        await expect(box.getByRole("link", { name: "Sign in to take part" })).toBeVisible();
        await expect(box.getByRole("button", { name: /^(Place a bid|Bid)$/ })).toHaveCount(0);
        await expect(page.getByTestId("lot-room-strip")).toHaveCount(0);
      });

      await test.step("the viewing and saleroom card gives the venue and the viewing", async () => {
        const card = page.getByRole("complementary", { name: "Viewing and the saleroom" });
        await expect(card.getByText("Test Saleroom")).toBeVisible();
        await expect(card.getByText(/Viewing /)).toBeVisible();
        await expect(card.getByRole("link", { name: "Request a viewing" })).toBeVisible();
      });
    });
  });
});
