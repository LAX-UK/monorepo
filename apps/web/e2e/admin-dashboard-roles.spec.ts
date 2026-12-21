import type { Page } from "@playwright/test";
import { HOME_SCHEMES, HOME_VIEWPORTS, expectNoFailedBlocks, openHome } from "./helpers/admin-home";
import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  expectNoSeriousAxeViolationsInMain,
  gotoAdminPath,
} from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { expect, test } from "./helpers/auth.fixture";

type Expect = (page: Page) => Promise<void>;

async function openWorks(page: Page): Promise<void> {
  await gotoAdminPath(page, "/admin/works");
  await dismissStaffPaletteIfOpen(page);
}

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const action = (page: Page, name: string) =>
  page.getByRole("main").getByRole("link", { name, exact: true });

/** The blocks each seeded role gets, from the role table in docs/design/bid-admin-home.md. */
const ROLES: Array<{ title: string; state: string; check: Expect }> = [
  {
    title: "administrator",
    state: roleAuthState.staffRoles,
    check: async (page) => {
      await expect(region(page, "Performance")).toBeVisible();
      await expect(region(page, "Needs you")).toBeVisible();
      await expect(region(page, "Sales")).toBeVisible();
      await expect(action(page, "New sale").first()).toBeVisible();
      // Money for finance.read: the hammer total and the money pipeline.
      await expect(page.getByText("Hammer total").first()).toBeVisible();
      await expect(page.getByText("Money pipeline").first()).toBeVisible();
      await expect(page.getByText("View only")).toHaveCount(0);
    },
  },
  {
    title: "sales manager",
    state: roleAuthState.operations,
    check: async (page) => {
      await expect(region(page, "Performance")).toBeVisible();
      await expect(action(page, "New sale").first()).toBeVisible();
      // No finance access: counts and rates, never money.
      await expect(page.getByText("Sell-through").first()).toBeVisible();
      await expect(page.getByText("Money pipeline")).toHaveCount(0);
      await expect(page.getByText("Hammer total")).toHaveCount(0);
    },
  },
  {
    title: "read-only",
    state: roleAuthState.readonlyStaff,
    check: async (page) => {
      await expect(page.getByText("View only").first()).toBeVisible();
      await expect(region(page, "Needs you")).toBeVisible();
      // The house at a glance with nothing to act on.
      await expect(page.getByRole("region", { name: "Assigned to you" })).toHaveCount(0);
      await expect(action(page, "New sale")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /customise/i })).toHaveCount(0);
      await expect(page.getByText("Money pipeline")).toHaveCount(0);
    },
  },
];

for (const role of ROLES) {
  test.describe(`admin home, ${role.title} @roles`, () => {
    test.use({ storageState: role.state });
    test.skip(!e2eEnabled, e2eSkipReason);
    // The first render of Home in a dev server compiles every block.
    test.setTimeout(120_000);

    for (const viewport of HOME_VIEWPORTS) {
      for (const scheme of HOME_SCHEMES) {
        test(`${viewport.name}px, ${scheme}: its blocks, no axe violations, no failures`, async ({
          page,
        }) => {
          await openHome(page, viewport, scheme);
          await role.check(page);
          await expectNoFailedBlocks(page);
          await expectNoSeriousAxeViolationsInMain(page);
        });
      }
    }
  });
}

test.describe("admin home, finance @roles", () => {
  test.use({ storageState: roleAuthState.finance });
  test.skip(!e2eEnabled, e2eSkipReason);

  // Finance staff are not on the platform shell, where Home lives: /admin still opens their own
  // overview until Home moves to a route they can open (a follow-up).
  test("still lands on the Finance overview", async ({ page }) => {
    await gotoAdminPath(page, "/admin");
    await expect(page).toHaveURL(/\/admin\/finance(?:\?|$)/);
    await expect(page.getByRole("heading", { name: /^finance$/i, level: 1 })).toBeVisible();
    await expectNoSeriousAxeViolationsInMain(page);
  });
});

test.describe("admin works inline action permissions @roles", () => {
  test.use({ storageState: roleAuthState.readonlyStaff });

  test.skip(!e2eEnabled, e2eSkipReason);
  // The first render of Works in a dev server compiles the whole page.
  test.setTimeout(120_000);

  test("read-only staff does not see capture or assign bulk actions on inbox", async ({ page }) => {
    await openWorks(page);
    const inbox = page.getByRole("heading", { name: /^your work$/i });
    await expect(inbox).toBeVisible();
    const forbidden = /^(capture|capture payment|assign to me)$/i;
    // Nothing on the page offers them directly.
    await expect(page.getByRole("button", { name: forbidden })).toHaveCount(0);
    // Each row's actions live in its menu: none may offer capture or assign.
    const table = page.getByRole("table", { name: /^your work$/i });
    const menus = table.getByRole("button", { name: /^actions for /i });
    const rows = Math.min(await menus.count(), 5);
    for (let index = 0; index < rows; index += 1) {
      await menus.nth(index).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(page.getByRole("menuitem", { name: forbidden })).toHaveCount(0);
      await page.keyboard.press("Escape");
      // Wait for the exit animation to unmount the menu before opening the next row's.
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
    // Selecting a row must not bring capture or assign into the bulk bar either.
    const select = table.getByRole("checkbox").nth(1);
    if ((await select.count()) > 0 && (await select.isVisible())) {
      await select.check();
      await expect(page.getByRole("button", { name: forbidden })).toHaveCount(0);
    }
  });
});
