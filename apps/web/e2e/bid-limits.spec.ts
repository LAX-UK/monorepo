import { type Browser, type Page, expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import {
  bidConfirmingIfAsked,
  bidThroughProxy,
  leaderOf,
  lotStateOf,
  openBidder,
  userIdOf,
} from "./helpers/bid-journey";
import { type TestLot, testLotSkipReason, withTestLot } from "./helpers/test-lot";

/**
 * Bid limits: a bid or maximum far above what the lot is expected to make is checked in a second
 * step, and one above the platform's bid ceiling is refused with its own notice. The lots have no
 * estimate, so the reference for the check is the next bid (£1,100) and anything over £11,000 is
 * large. Each dialog flow runs on a computer and on a phone, in light and dark.
 *
 * The server asks for a confirmation token only when `BID_LARGE_CONFIRM_MODE=enforce`. These runs
 * leave it at its default, `shadow`: the server counts what it would have asked and lets the bid
 * through, while the lot page shows the check anyway. So the dialog flows hold in both modes, and
 * the direct requests send the token if the server asks for one.
 *
 * Not covered here: a maximum capped at the ceiling when an absentee bid is replayed (the worker
 * does that, and no browser run starts it) and a sales manager raising a ceiling in Bid admin,
 * which has its own change. The lot's ceiling is raised in the database in its place.
 */

const START = 1000;
const INCREMENT = 100;
const NEXT_BID = START + INCREMENT;
const LARGE_MAXIMUM = 150_000;
const ORDINARY_MAXIMUM = 1500;
const ABOVE_CEILING = 150_000_000;
const RAISED_CEILING = 200_000_000;
/** The platform default (migration 0449), used when the settings row cannot be read. */
const DEFAULT_CEILING = 100_000_000;

const VARIANTS = [
  { name: "desktop, light", viewport: { width: 1280, height: 800 }, colorScheme: "light" },
  { name: "desktop, dark", viewport: { width: 1280, height: 800 }, colorScheme: "dark" },
  { name: "375px, light", viewport: { width: 375, height: 812 }, colorScheme: "light" },
  { name: "375px, dark", viewport: { width: 375, height: 812 }, colorScheme: "dark" },
] as const;

const money = (amount: number) => `£${amount.toLocaleString("en-GB")}`;

const TECHNICAL_MAXIMUM = 1_000_000_000;

/**
 * The lot's effective ceiling as the database holds it: the largest of the platform default, the
 * sale's ceiling and the lot's own, capped at the technical maximum (docs/design/bid-limits.md, R2).
 */
async function effectiveCeiling(lot: TestLot): Promise<number> {
  const row = await lot.db.query<{
    platform: string | null;
    sale: string | null;
    lot: string | null;
  }>(
    `select (select value from bid_bidding_setting where key = 'bid_ceiling_default') as platform,
            s.bid_ceiling as sale, l.bid_ceiling as lot
       from lot l left join sales s on s.id = l.sale_id
      where l.id = $1`,
    [lot.id],
  );
  const found = row.rows[0];
  const platform = Number(found?.platform);
  const candidates = [
    Number.isFinite(platform) && platform > 0 ? platform : DEFAULT_CEILING,
    ...[found?.sale, found?.lot].map(Number).filter((value) => Number.isFinite(value) && value > 0),
  ];
  return Math.min(Math.max(...candidates), TECHNICAL_MAXIMUM);
}

/** The page really is in the theme the variant claims: a saved profile theme can override it. */
async function expectTheme(page: Page, scheme: "light" | "dark") {
  const html = page.locator("html");
  if (scheme === "dark") await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
  else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
}

/** Opens the bid dialog on an open lot and types a maximum of the given amount. */
async function typeMaximum(page: Page, lot: TestLot, amount: number, scheme?: "light" | "dark") {
  await page.goto(lot.path, { waitUntil: "domcontentloaded" });
  if (scheme) await expectTheme(page, scheme);
  const bidButton = page.getByRole("button", { name: /^bid £/i }).first();
  await expect(bidButton).toBeEnabled({ timeout: 30_000 });
  await bidButton.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /set a maximum bid/i }).click();
  await dialog.getByRole("button", { name: "Type an amount" }).click();
  await dialog.getByLabel("Your maximum").fill(String(amount));
  return dialog;
}

for (const variant of VARIANTS) {
  test.describe(`bid limits in the bid dialog (${variant.name}) @journey`, () => {
    test.skip(!e2eEnabled, e2eSkipReason);
    test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

    const open = (browser: Browser, baseURL: string | undefined) =>
      openBidder(browser, roleAuthState.client, baseURL, {
        viewport: variant.viewport,
        colorScheme: variant.colorScheme,
      });

    test("an extra zero is checked: the bidder changes the amount and the lower maximum is set", async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      await withTestLot(
        { title: "E2E extra zero lot", start: START, increment: INCREMENT },
        async (lot) => {
          const bidder = await open(browser, baseURL);
          try {
            const bidderId = await userIdOf(bidder.page);
            const dialog = await typeMaximum(bidder.page, lot, LARGE_MAXIMUM, variant.colorScheme);

            await test.step("the amount is checked before anything is sent", async () => {
              await dialog.getByRole("button", { name: /^confirm maximum of/i }).click();
              const check = dialog.getByRole("group", { name: "Check this amount" });
              await expect(check).toBeVisible();
              await expect(check).toContainText(
                `${money(LARGE_MAXIMUM)} is more than ten times the next bid of ${money(NEXT_BID)}.`,
              );
              await expect(
                dialog.getByRole("button", {
                  name: `Yes, set ${money(LARGE_MAXIMUM)} as my maximum`,
                }),
              ).toBeVisible();
              expect(await leaderOf(lot)).toBeNull();
            });

            await test.step("Change amount returns to the field, and an ordinary maximum goes through", async () => {
              await dialog.getByRole("button", { name: "Change amount" }).click();
              await expect(dialog.getByRole("group", { name: "Check this amount" })).toBeHidden();
              const field = dialog.getByLabel("Your maximum");
              await expect(field).toBeFocused();
              await field.fill(String(ORDINARY_MAXIMUM));
              await dialog.getByRole("button", { name: /^confirm maximum of/i }).click();
              await expect(dialog).toBeHidden({ timeout: 20_000 });
              expect(await leaderOf(lot)).toBe(bidderId);
              expect((await lotStateOf(lot)).currentPrice).toBe(NEXT_BID);
            });
          } finally {
            await bidder.close();
          }
        },
      );
    });

    test("a large maximum the bidder confirms is set, and they lead", async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      await withTestLot(
        { title: "E2E large maximum lot", start: START, increment: INCREMENT },
        async (lot) => {
          const bidder = await open(browser, baseURL);
          try {
            const bidderId = await userIdOf(bidder.page);
            const dialog = await typeMaximum(bidder.page, lot, LARGE_MAXIMUM, variant.colorScheme);
            await dialog.getByRole("button", { name: /^confirm maximum of/i }).click();
            await dialog
              .getByRole("button", { name: `Yes, set ${money(LARGE_MAXIMUM)} as my maximum` })
              .click();
            await expect(dialog).toBeHidden({ timeout: 20_000 });

            expect(await leaderOf(lot)).toBe(bidderId);
            expect((await lotStateOf(lot)).currentPrice).toBe(NEXT_BID);
            await expect(bidder.page.getByText("You're leading").first()).toBeVisible({
              timeout: 20_000,
            });
            const kept = await bidder.page.request.get(`/api/bff/lots/${lot.id}/auto-bid`);
            expect(kept.ok(), await kept.text()).toBe(true);
            const keptBody = (await kept.json()) as Record<string, unknown>;
            const keptRecord = (keptBody.data ?? keptBody) as Record<string, unknown>;
            const keptAmount = Number(
              keptRecord.maxAutoBidAmount ?? keptRecord.maxAmount ?? keptRecord.max_amount,
            );
            expect(keptAmount, JSON.stringify(keptBody)).toBe(LARGE_MAXIMUM);
          } finally {
            await bidder.close();
          }
        },
      );
    });

    test("a large maximum left before the lot opens is confirmed and kept", async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      await withTestLot(
        { title: "E2E large absentee lot", start: START, increment: INCREMENT, scheduled: true },
        async (lot) => {
          const bidder = await open(browser, baseURL);
          try {
            const bidderId = await userIdOf(bidder.page);
            const { page } = bidder;
            await page.goto(lot.path, { waitUntil: "domcontentloaded" });
            await expectTheme(page, variant.colorScheme);
            await page
              .getByRole("button", { name: "Set a maximum bid" })
              .click({ timeout: 30_000 });
            const dialog = page.getByRole("dialog");
            await dialog.getByRole("button", { name: "Type an amount" }).click();
            await dialog.getByLabel("Your maximum").fill(String(LARGE_MAXIMUM));
            await dialog.getByRole("button", { name: /^confirm maximum of/i }).click();
            await expect(dialog.getByRole("group", { name: "Check this amount" })).toBeVisible();
            await dialog
              .getByRole("button", { name: `Yes, leave ${money(LARGE_MAXIMUM)} as my maximum` })
              .click();
            await expect(dialog).toBeHidden({ timeout: 20_000 });

            const kept = await lot.db.query<{ user_id: string; max_amount: string }>(
              "select user_id, max_amount from absentee_bid where lot_id = $1",
              [lot.id],
            );
            expect(kept.rows.map((row) => [row.user_id, Number(row.max_amount)])).toEqual([
              [bidderId, LARGE_MAXIMUM],
            ]);
            const bids = await lot.db.query("select 1 from bid where lot_id = $1", [lot.id]);
            expect(bids.rowCount).toBe(0);
          } finally {
            await bidder.close();
          }
        },
      );
    });

    test("an amount above the ceiling is checked, then refused with the ceiling's notice", async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      await withTestLot(
        { title: "E2E above ceiling lot", start: START, increment: INCREMENT },
        async (lot) => {
          const bidder = await open(browser, baseURL);
          try {
            const ceiling = await effectiveCeiling(lot);
            const dialog = await typeMaximum(bidder.page, lot, ABOVE_CEILING, variant.colorScheme);
            // The lot page does not know the ceiling, so it asks for the check first.
            await dialog.getByRole("button", { name: /^confirm maximum of/i }).click();
            await dialog
              .getByRole("button", { name: `Yes, set ${money(ABOVE_CEILING)} as my maximum` })
              .click();

            const notice = dialog.getByRole("alert");
            await expect(notice).toContainText("This amount is too high to bid online");
            await expect(notice).toContainText(
              `lax bid accepts bids up to ${money(ceiling)} on this lot.`,
            );
            await expect(
              notice.getByRole("link", { name: "Contact client services" }),
            ).toBeVisible();
            await expect(dialog).toBeVisible();
            expect(await leaderOf(lot)).toBeNull();
            expect((await lotStateOf(lot)).currentPrice).toBe(START);

            await notice.getByRole("button", { name: "Change amount" }).click();
            await expect(dialog.getByLabel("Your maximum")).toBeFocused();
          } finally {
            await bidder.close();
          }
        },
      );
    });
  });
}

test.describe("bid limits on the server @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(testLotSkipReason !== null, testLotSkipReason ?? "");

  test("a bid above the ceiling is refused, and succeeds once the lot's ceiling is raised", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E raised ceiling lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          const ceiling = await effectiveCeiling(lot);
          expect(ABOVE_CEILING).toBeGreaterThan(ceiling);

          await test.step("an amount above the ceiling is refused, whatever the confirm mode", async () => {
            const refused = await bidThroughProxy(bidder, lot, ABOVE_CEILING);
            expect(refused.status(), await refused.text()).toBe(400);
            expect(((await refused.json()) as { code?: string }).code).toBe("bid_above_ceiling");
            expect(await leaderOf(lot)).toBeNull();
          });

          await test.step("a maximum above the ceiling is refused too", async () => {
            const refused = await bidThroughProxy(bidder, lot, NEXT_BID, ABOVE_CEILING);
            expect(refused.status(), await refused.text()).toBe(400);
            expect(((await refused.json()) as { code?: string }).code).toBe("bid_above_ceiling");
            expect(await leaderOf(lot)).toBeNull();
          });

          await test.step("with the lot's ceiling raised the same bid goes through", async () => {
            // The staff change is covered on its own; the column is what it writes.
            await lot.db.query("update lot set bid_ceiling = $2 where id = $1", [
              lot.id,
              RAISED_CEILING,
            ]);
            const { answer } = await bidConfirmingIfAsked(bidder, lot, ABOVE_CEILING);
            expect(answer.status(), await answer.text()).toBe(201);
            expect(await leaderOf(lot)).toBe(bidderId);
            expect((await lotStateOf(lot)).currentPrice).toBe(ABOVE_CEILING);
          });
        } finally {
          await bidder.close();
        }
      },
    );
  });

  test("a large bid sent straight to the API ends placed in either confirm mode", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E large bid lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        try {
          const bidderId = await userIdOf(bidder.page);
          // Over ten times the next bid and over £1,000, and well under the ceiling. In shadow the
          // first answer stands (the server only counts it); in enforce a token is asked for and
          // used. Both end with the bid placed.
          const { answer, asked } = await bidConfirmingIfAsked(bidder, lot, LARGE_MAXIMUM);
          expect(answer.status(), `asked for a token: ${asked}`).toBe(201);
          expect(await leaderOf(lot)).toBe(bidderId);
          expect((await lotStateOf(lot)).currentPrice).toBe(LARGE_MAXIMUM);
        } finally {
          await bidder.close();
        }
      },
    );
  });

  test("exactly ten times the next bid is not asked about", async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    await withTestLot(
      { title: "E2E ten times lot", start: START, increment: INCREMENT },
      async (lot) => {
        const bidder = await openBidder(browser, roleAuthState.client, baseURL);
        try {
          // Ten times £1,100 is £11,000: not more than ten times, so no confirmation in any mode.
          const { answer, asked } = await bidConfirmingIfAsked(bidder, lot, 10 * NEXT_BID);
          expect(asked).toBe(false);
          expect(answer.status(), await answer.text()).toBe(201);
        } finally {
          await bidder.close();
        }
      },
    );
  });
});
