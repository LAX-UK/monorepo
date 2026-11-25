import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { type TestLot, testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Plan B-03 and B-04 (without the websocket and email halves, which stay manual): a bidder places
 * a bid on an open English lot through the lot page, is shown as leading and listed in My bids; a
 * second bidder outbids them; the first bidder then sees the outbid state and can bid again.
 *
 * Both bidders start from their saved sessions (the specs in this file never sign them out), on a
 * lot made for the run.
 */

const START = 1000;
const INCREMENT = 100;

async function openBidder(browser: Browser, storageState: string, baseURL?: string) {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const context = await browser.newContext({ storageState, baseURL: origin });
  return { page: await context.newPage(), origin, close: () => context.close() };
}

async function userIdOf(page: Page): Promise<string> {
  const res = await page.request.get("/api/auth/me");
  expect(res.ok(), `/api/auth/me answered ${res.status()}`).toBe(true);
  const body = (await res.json()) as { data?: { id?: string } };
  const id = body.data?.id;
  if (!id) throw new Error("The signed-in user has no id in /api/auth/me");
  return id;
}

async function leaderOf(lot: TestLot): Promise<string | null> {
  const row = await lot.db.query<{ bidder_id: string }>(
    "select bidder_id from bid where lot_id = $1 and is_winning = true",
    [lot.id],
  );
  return row.rows[0]?.bidder_id ?? null;
}

test.describe("placing a bid and being outbid @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("a bid from the lot page leads, is listed, and an outbid bidder can bid again (B-03, B-04)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await withTestLot(
      { title: "E2E bidding duel lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        const rival = await openBidder(browser, roleAuthState.buyer, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          const rivalId = await userIdOf(rival.page);
          const { page } = bidder;

          await test.step("the bidder bids from the lot page and the bid is confirmed", async () => {
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            const bidButton = page.getByRole("button", { name: /^bid £/i }).first();
            await expect(bidButton).toBeEnabled({ timeout: 30_000 });
            await bidButton.click();
            const dialog = page.getByRole("dialog", { name: /place a bid/i });
            await expect(dialog).toBeVisible();
            await dialog.getByRole("button", { name: /confirm bid of/i }).click();
            await expect(page.getByText(/bid placed at/i).first()).toBeVisible({ timeout: 20_000 });
            expect(await leaderOf(lot)).toBe(bidderId);
          });

          await test.step("the bid is listed in My bids", async () => {
            await page.goto("/bids", { waitUntil: "domcontentloaded" });
            await expect(page.getByText(lot.title).first()).toBeVisible({ timeout: 20_000 });
          });

          await test.step("a rival outbids them through the same proxy the page uses", async () => {
            const res = await rival.page.request.post("/api/bff/bids", {
              headers: {
                origin: rival.origin,
                "content-type": "application/json",
                "idempotency-key": randomUUID(),
              },
              data: { lotId: lot.id, amount: START + 3 * INCREMENT },
            });
            expect(res.status(), await res.text()).toBe(201);
            expect(await leaderOf(lot)).toBe(rivalId);
          });

          await test.step("the first bidder sees they were outbid and can bid again", async () => {
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            await expect(page.getByText(/^outbid$|you.ve been outbid/i).first()).toBeVisible({
              timeout: 30_000,
            });
            const again = page.getByRole("button", { name: /^bid £/i }).first();
            await expect(again).toBeEnabled();
            await again.click();
            const dialog = page.getByRole("dialog", { name: /place a bid/i });
            await dialog.getByRole("button", { name: /confirm bid of/i }).click();
            await expect(page.getByText(/bid placed at/i).first()).toBeVisible({ timeout: 20_000 });
            expect(await leaderOf(lot)).toBe(bidderId);
          });
        } finally {
          await bidder.close();
          await rival.close();
        }
      },
    );
  });
});
