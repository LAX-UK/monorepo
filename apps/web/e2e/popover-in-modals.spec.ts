import { expect, test } from "@playwright/test";
import { e2eEnabled, e2eSkipReason } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { extraSalesSkipReason, withExtraSales } from "./helpers/extra-sales";
import { ORGANISATION_JOURNEY_NAMES, openAs } from "./helpers/organisation-journeys";

/**
 * A centred dialog is placed with a transform, which makes it the containing block of anything
 * `position: fixed` inside it. A popover published into it would be positioned against, and clipped
 * by, the dialog; a date picker near its bottom edge would lose its calendar. Popovers there keep
 * portalling to the body, so the whole calendar must be on screen.
 */

const { approved } = ORGANISATION_JOURNEY_NAMES;

test.describe("popovers inside a centred dialog @roles", () => {
  test.skip(!e2eEnabled, e2eSkipReason);

  for (const viewport of [
    { width: 1440, height: 760, label: "1440" },
    { width: 375, height: 700, label: "375" },
  ]) {
    test(`the lower date picker shows its whole calendar at ${viewport.label}`, async ({
      browser,
      baseURL,
    }) => {
      test.setTimeout(60_000);
      const admin = await openAs(browser, roleAuthState.orgAdmin, approved, baseURL);
      const { page } = admin;
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/team/bidding");
      await page.getByRole("button", { name: "Authorise a buyer agent" }).first().click();
      // With several agents the button opens a menu of them first.
      const agentItem = page.getByRole("menuitem").first();
      if (await agentItem.isVisible().catch(() => false)) await agentItem.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();

      // The Ends picker is the lower of the two date fields.
      await dialog.getByText("Choose a date").last().click();
      const calendar = page.getByRole("grid").first();
      await expect(calendar).toBeVisible();

      // On a phone the picker rises as a sheet: measure once it has stopped moving.
      let previous = "";
      await expect
        .poll(async () => {
          const now = JSON.stringify(await calendar.boundingBox());
          const settled = now === previous;
          previous = now;
          return settled;
        })
        .toBe(true);
      const box = await calendar.boundingBox();
      expect(box, "the calendar has a box").not.toBeNull();
      const { x, y, width, height } = box as NonNullable<typeof box>;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(viewport.width);
      expect(y + height).toBeLessThanOrEqual(viewport.height);

      // Nothing clips it: the element under each corner of the calendar belongs to its own panel (popover or sheet).
      const unclipped = await calendar.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const corners: [number, number][] = [
          [r.left + 2, r.top + 2],
          [r.right - 2, r.top + 2],
          [r.left + 2, r.bottom - 2],
          [r.right - 2, r.bottom - 2],
        ];
        return corners.every(([cx, cy]) => {
          const hit = document.elementFromPoint(cx, cy);
          return (
            hit !== null &&
            el.closest("[data-slot=popover-content], [role=dialog]")?.contains(hit) === true
          );
        });
      });
      expect(unclipped, "every corner of the calendar is visible").toBe(true);
      await admin.close();
    });
  }
});

// The filter sheet is a modal dialog that locks page scroll; a picker list opened inside it must
// still take the wheel. The seed may hold few sales, so the test adds enough to overflow the list.
// Without DATABASE_URL it skips locally but fails in CI, so the gate cannot pass without running it.
test.describe("pickers inside the lots filter sheet @roles", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.use({ storageState: roleAuthState.staff });

  test("sale list in the lots filter sheet scrolls with the wheel", async ({ page }) => {
    if (process.env.CI === "true" && extraSalesSkipReason !== null) {
      throw new Error(extraSalesSkipReason);
    }
    test.skip(extraSalesSkipReason !== null, extraSalesSkipReason ?? "");
    await withExtraSales(12, async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/admin/lots");
      await page.getByRole("button", { name: /^filter\b/i }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("combobox", { name: "Sale" }).click();
      const list = page.getByRole("listbox");
      await expect(list).toBeVisible();
      expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
      await list.hover();
      await page.mouse.wheel(0, 200);
      await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    });
  });
});
