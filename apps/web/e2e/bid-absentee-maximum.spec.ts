import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { RIVAL_BIDDER_STATE, lotStateOf, openBidder, userIdOf } from "./helpers/bid-journey";
import { testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Plan B-06 (the recording half; replaying the maximum when the lot opens needs the worker, which
 * no browser run starts): on a lot that has not opened, a bidder leaves a maximum from the bid
 * dialog. It is kept for them, no live bid is made, staff can see it, and another bidder cannot.
 */

const START = 1000;
const INCREMENT = 100;
const MAXIMUM = 1500;

test.describe("maximum left before a lot opens @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("a maximum left on a lot that has not opened is kept and shown only to staff (B-06)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E advance maximum lot", start: START, increment: INCREMENT, scheduled: true },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, RIVAL_BIDDER_STATE, baseURL);
        const staff = await openBidder(browser, roleAuthState.staff, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          const listUrl = `/api/bff/lots/${lot.id}/scheduled-maximums`;

          await test.step("the bidder leaves a maximum from the bid dialog", async () => {
            const { page } = bidder;
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            await page
              .getByRole("button", { name: "Set a maximum bid" })
              .click({ timeout: 30_000 });
            const dialog = page.getByRole("dialog");
            const choices = dialog.getByLabel("Your maximum");
            const wanted = choices.locator("option", {
              hasText: new RegExp(`^£${MAXIMUM.toLocaleString("en-GB")}$`),
            });
            await choices.selectOption(await wanted.getAttribute("value"));
            await dialog.getByRole("button", { name: /confirm maximum/i }).click();
            await expect(dialog).toBeHidden({ timeout: 20_000 });
          });

          await test.step("it is kept for them and no live bid was made", async () => {
            const kept = await lot.db.query<{
              user_id: string;
              max_amount: string;
              status: string;
            }>("select user_id, max_amount, status from absentee_bid where lot_id = $1", [lot.id]);
            expect(kept.rows).toHaveLength(1);
            expect(kept.rows[0]?.user_id).toBe(bidderId);
            expect(Number(kept.rows[0]?.max_amount)).toBe(MAXIMUM);
            expect(kept.rows[0]?.status).toBe("scheduled");
            const bids = await lot.db.query("select 1 from bid where lot_id = $1", [lot.id]);
            expect(bids.rowCount).toBe(0);
            expect((await lotStateOf(lot)).currentPrice).toBe(START);
          });

          await test.step("staff can see the waiting maximum", async () => {
            const res = await staff.page.request.get(listUrl);
            expect(res.ok(), await res.text()).toBe(true);
            const body = (await res.json()) as {
              data: { userId: string; maxAmount: string }[];
            };
            expect(body.data.map((row) => [row.userId, Number(row.maxAmount)])).toEqual([
              [bidderId, MAXIMUM],
            ]);
          });

          await test.step("another bidder cannot read the list", async () => {
            const res = await rival.page.request.get(listUrl, { failOnStatusCode: false });
            expect(res.status()).toBe(403);
            expect(await res.text()).not.toContain(String(MAXIMUM));
          });
        } finally {
          await bidder.close();
          await rival.close();
          await staff.close();
        }
      },
    );
  });
});
