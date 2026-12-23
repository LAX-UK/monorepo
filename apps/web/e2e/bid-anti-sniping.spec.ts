import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { RIVAL_BIDDER_STATE, bidThroughProxy, lotStateOf, openBidder } from "./helpers/bid-journey";
import { testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Plan B-08 (the closing half stays with the worker): a bid in the last two minutes of a lot moves
 * its closing time on by 30 seconds, and again for the next such bid; a bid well before the end
 * does not move it. Runs on lots made for the run, one closing in 90 seconds and one in three
 * hours. The live update to other open browsers needs the realtime server and stays manual.
 */

const START = 1000;
const INCREMENT = 100;
const EXTENSION_MS = 30_000;

test.describe("anti-sniping extension @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("a bid in the last two minutes extends the close by 30 seconds each time (B-08)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E closing lot", start: START, increment: INCREMENT, endsInSeconds: 90 },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, RIVAL_BIDDER_STATE, baseURL);
        try {
          const before = (await lotStateOf(lot)).endTime;

          await test.step("a bid with 90 seconds left moves the close on by 30 seconds", async () => {
            const res = await bidThroughProxy(bidder, lot, START + INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            const after = (await lotStateOf(lot)).endTime;
            expect(after.getTime() - before.getTime()).toBe(EXTENSION_MS);
          });

          await test.step("a rival's bid in the window extends it again", async () => {
            const first = (await lotStateOf(lot)).endTime;
            const res = await bidThroughProxy(rival, lot, START + 2 * INCREMENT);
            expect(res.status(), await res.text()).toBe(201);
            const second = (await lotStateOf(lot)).endTime;
            expect(second.getTime() - first.getTime()).toBe(EXTENSION_MS);
          });
        } finally {
          await bidder.close();
          await rival.close();
        }
      },
    );
  });

  test("a bid well before the close leaves the closing time alone (B-08)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E early bid lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        try {
          const before = (await lotStateOf(lot)).endTime;
          const res = await bidThroughProxy(bidder, lot, START + INCREMENT);
          expect(res.status(), await res.text()).toBe(201);
          expect((await lotStateOf(lot)).endTime.getTime()).toBe(before.getTime());
        } finally {
          await bidder.close();
        }
      },
    );
  });
});
