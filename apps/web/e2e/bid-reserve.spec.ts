import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { RIVAL_BIDDER_STATE, bidThroughProxy, openBidder } from "./helpers/bid-journey";
import { testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Plan B-07 (the live half; the lot closing as unsold or sold needs the worker, which no browser
 * run starts): a lot with a reserve says "Reserve not yet met" until the bidding reaches it, then
 * "Reserve met". The reserve figure itself is never sent to a bidder: not in the page, and not in
 * the lot the browser proxy returns. The reserve is a figure no bid step lands on, so its text
 * cannot appear by chance in a price.
 */

const START = 1000;
const INCREMENT = 100;
const RESERVE = 1850;

test.describe("reserve @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("the lot shows whether the reserve is met and never the reserve itself (B-07)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await withTestLot(
      { title: "E2E reserve lot", start: START, increment: INCREMENT, reserve: RESERVE },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, RIVAL_BIDDER_STATE, baseURL);
        try {
          const { page } = bidder;

          async function expectReserveHidden(): Promise<void> {
            // What a person can read on the page, not the raw markup.
            const visible = await page.locator("body").innerText();
            expect(visible).not.toMatch(/1,?850/);
            const api = await page.request.get(`/api/bff/lots/${lot.id}`);
            expect(api.ok(), `the lot read answered ${api.status()}`).toBe(true);
            const lotRead = JSON.stringify(await api.json());
            // No reserve key carries a value, and the figure is nowhere in the read.
            expect(lotRead).not.toMatch(/"reserve(Price)?"\s*:\s*"?\d/i);
            expect(lotRead).not.toContain("1850");
          }

          await test.step("with bids under the reserve the lot says so and shows no figure", async () => {
            const res = await bidThroughProxy(rival, lot, START + INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            await expect(page.getByText(/reserve not yet met/i).first()).toBeVisible({
              timeout: 30_000,
            });
            await expect(page.getByText(/reserve met/i)).toHaveCount(0);
            await expectReserveHidden();
          });

          await test.step("a bid that reaches the reserve flips it to met, still with no figure", async () => {
            const res = await bidThroughProxy(bidder, lot, RESERVE + 50);
            expect(res.status(), await res.text()).toBe(201);
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            await expect(page.getByText(/reserve met/i).first()).toBeVisible({ timeout: 30_000 });
            await expect(page.getByText(/reserve not yet met/i)).toHaveCount(0);
            await expectReserveHidden();
          });
        } finally {
          await bidder.close();
          await rival.close();
        }
      },
    );
  });
});
