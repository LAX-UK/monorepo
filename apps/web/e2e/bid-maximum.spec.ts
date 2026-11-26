import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import {
  RIVAL_BIDDER_STATE,
  bidThroughProxy,
  leaderOf,
  lotStateOf,
  openBidder,
  userIdOf,
} from "./helpers/bid-journey";
import { testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Plan B-05: a bidder sets a maximum from the bid dialog and the system bids for them one step at
 * a time. A rival who bids below it leaves them leading at the next step; one who bids above it
 * takes the lead. The maximum can be read back and cancelled. Runs on a lot made for the run.
 */

const START = 1000;
const INCREMENT = 100;
const MAXIMUM = 1500;

test.describe("maximum bid @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("a maximum can be read back and cancelled, after which a rival's next bid leads (B-05)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E cancel maximum lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, RIVAL_BIDDER_STATE, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          const rivalId = await userIdOf(rival.page);
          const maximumUrl = `/api/bff/lots/${lot.id}/auto-bid`;

          await test.step("a first bid below the next step is refused; the next step is accepted", async () => {
            // The next bid is the current price plus one increment, even for the first bid.
            for (const amount of [START, START + INCREMENT - 1]) {
              const refused = await bidThroughProxy(bidder, lot, amount, MAXIMUM);
              expect(refused.status(), `${amount} should be refused`).toBeGreaterThanOrEqual(400);
              expect(refused.status()).toBeLessThan(500);
              expect(await leaderOf(lot)).toBeNull();
            }
          });

          await test.step("a maximum placed with the first bid is kept for the bidder", async () => {
            const res = await bidThroughProxy(bidder, lot, START + INCREMENT, MAXIMUM);
            expect(res.status(), await res.text()).toBe(201);
            const kept = await bidder.page.request.get(maximumUrl);
            expect(kept.ok(), await kept.text()).toBe(true);
            expect(await kept.text()).toContain(String(MAXIMUM));
          });

          await test.step("another bidder cannot read it", async () => {
            const other = await rival.page.request.get(maximumUrl);
            expect(await other.text()).not.toContain(String(MAXIMUM));
          });

          await test.step("cancelling it clears it", async () => {
            const res = await bidder.page.request.delete(maximumUrl, {
              headers: { origin: bidder.origin },
              failOnStatusCode: false,
            });
            expect(res.ok(), await res.text()).toBe(true);
            const after = await bidder.page.request.get(maximumUrl);
            expect(await after.text()).not.toContain(String(MAXIMUM));
          });

          await test.step("the rival's next bid now takes the lead", async () => {
            const res = await bidThroughProxy(rival, lot, START + 2 * INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            expect(await leaderOf(lot)).toBe(rivalId);
            expect(await leaderOf(lot)).not.toBe(bidderId);
            expect((await lotStateOf(lot)).currentPrice).toBe(START + 2 * INCREMENT);
          });
        } finally {
          await bidder.close();
          await rival.close();
        }
      },
    );
  });

  test("a maximum holds the lead against lower bids and gives way to a higher one (B-05)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await withTestLot(
      { title: "E2E maximum bid lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, RIVAL_BIDDER_STATE, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          const rivalId = await userIdOf(rival.page);

          await test.step("the bidder sets a maximum from the bid dialog and leads at the next bid", async () => {
            const { page } = bidder;
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            const bidButton = page.getByRole("button", { name: /^bid £/i }).first();
            await expect(bidButton).toBeEnabled({ timeout: 30_000 });
            await bidButton.click();
            // Choosing a maximum renames the dialog, so it is found by its role alone.
            const dialog = page.getByRole("dialog");
            await dialog.getByRole("radio", { name: /set a maximum bid/i }).click();
            const choices = dialog.getByLabel("Your maximum");
            const wanted = choices.locator("option", {
              hasText: new RegExp(`^£${MAXIMUM.toLocaleString("en-GB")}$`),
            });
            await choices.selectOption(await wanted.getAttribute("value"));
            await dialog.getByRole("button", { name: /confirm maximum/i }).click();
            await expect(dialog).toBeHidden({ timeout: 20_000 });
            expect(await leaderOf(lot)).toBe(bidderId);
            expect((await lotStateOf(lot)).currentPrice).toBe(START + INCREMENT);
          });

          await test.step("a lower bid from a rival is answered at the next step and the bidder keeps the lead", async () => {
            const res = await bidThroughProxy(rival, lot, START + 2 * INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            expect(await leaderOf(lot)).toBe(bidderId);
            expect((await lotStateOf(lot)).currentPrice).toBe(START + 3 * INCREMENT);
          });

          await test.step("a bid above the maximum takes the lead", async () => {
            const res = await bidThroughProxy(rival, lot, MAXIMUM + INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            expect(await leaderOf(lot)).toBe(rivalId);
            expect((await lotStateOf(lot)).currentPrice).toBe(MAXIMUM + INCREMENT);
          });
        } finally {
          await bidder.close();
          await rival.close();
        }
      },
    );
  });
});
