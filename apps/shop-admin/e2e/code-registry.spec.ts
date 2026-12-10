import { type Page, expect, test } from "@playwright/test";
import { expectNoSeriousAxeViolations } from "./support/axe.js";
import {
  type StaffSession,
  type StaffTheme,
  administratorAccount,
  closeStaffSession,
  e2eEnabled,
  openStaffPage,
  openStaffSession,
} from "./support/page-session.js";

/*
 * LAX's code registries in lax admin (docs/design/zoho-catalogue-master.md 10.2, PR 4) against the
 * running stack: an Administrator adds a maker code, a taken code is refused beside the field, and
 * no row can be renamed or removed; the three registries pass axe in both themes and fit a 375px
 * phone. Entries are append-only, so each run adds a fresh code.
 */

const CODES_PATH = "/from-zoho?tab=codes";
const account = administratorAccount();

const rowOf = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

/** A maker code no earlier run used: a letter and three digits. */
function freshMakerCode(): string {
  const letter = "ABCDEFHIJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)];
  return `${letter}${100 + Math.floor(Math.random() * 900)}`;
}

async function openCodes(page: Page, kind?: "collections" | "makers") {
  await openStaffPage(page, kind ? `${CODES_PATH}&codes=${kind}` : CODES_PATH);
  await expect(page.getByRole("link", { name: "Codes" })).toHaveAttribute("aria-current", "page");
}

test.describe("lax admin code registries @a11y", () => {
  test.setTimeout(120_000);
  test.skip(
    !e2eEnabled || !account,
    "Set PLAYWRIGHT_E2E=1 and administrator credentials (SHOP_ADMIN_ACCEPTANCE_* or PLAYWRIGHT_STAFF_*).",
  );

  async function session(
    browser: Parameters<typeof openStaffSession>[0]["browser"],
    baseURL: string | undefined,
    theme: StaffTheme,
    viewport = { width: 1440, height: 1000 },
  ): Promise<StaffSession> {
    if (!account || !baseURL) throw new Error("Not configured");
    return openStaffSession({ browser, baseURL, account, theme, viewport });
  }

  test("an Administrator adds a maker code; a taken code is refused; nothing is renamed", async ({
    browser,
    baseURL,
  }) => {
    const opened = await session(browser, baseURL, "light");
    try {
      const { page } = opened;
      await openCodes(page, "makers");
      await page.getByRole("button", { name: "Add maker code" }).first().click();
      const add = page.getByRole("dialog", { name: "Add maker code" });
      // Nothing typed: the summary and the fields say what is missing.
      await add.getByRole("button", { name: "Add maker code" }).click();
      await expect(add.getByText("Code: Enter the code.")).toBeVisible();
      await expect(add.getByText("Name: Enter the name.")).toBeVisible();

      let code = freshMakerCode();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        if ((await rowOf(page, code).count()) === 0) break;
        code = freshMakerCode();
      }
      await add.getByLabel(/^Code/).fill(code.toLowerCase());
      await expect(add.getByLabel(/^Code/)).toHaveValue(code);
      await add.getByLabel(/^Name/).fill(`E2E maker ${code}`);
      await add.getByRole("button", { name: "Add maker code" }).click();
      await expect(add).toBeHidden();
      await expect(rowOf(page, `E2E maker ${code}`)).toContainText(code);

      // The same code again is refused beside Code.
      await page.getByRole("button", { name: "Add maker code" }).first().click();
      const again = page.getByRole("dialog", { name: "Add maker code" });
      await again.getByLabel(/^Code/).fill(code);
      await again.getByLabel(/^Name/).fill("Another");
      await again.getByRole("button", { name: "Add maker code" }).click();
      await expect(again.getByText(`Code: Maker code ${code} is already used.`)).toBeVisible();
      await again.getByRole("button", { name: "Cancel" }).click();

      // Append-only: no row actions, no edit on click.
      await expect(page.getByRole("button", { name: /Actions for/ })).toHaveCount(0);
      await rowOf(page, `E2E maker ${code}`).getByText(`E2E maker ${code}`).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    } finally {
      await closeStaffSession(opened);
    }
  });

  for (const theme of ["light", "dark"] as const satisfies readonly StaffTheme[]) {
    test(`the three registries pass axe (${theme})`, async ({ browser, baseURL }) => {
      const opened = await session(browser, baseURL, theme);
      try {
        const { page } = opened;
        for (const kind of [undefined, "collections", "makers"] as const) {
          await openCodes(page, kind);
          await expectNoSeriousAxeViolations(page, `${CODES_PATH} ${kind ?? "artists"} ${theme}`);
        }
      } finally {
        await closeStaffSession(opened);
      }
    });
  }

  test("Codes fits a 375px phone", async ({ browser, baseURL }) => {
    const opened = await session(browser, baseURL, "light", { width: 375, height: 812 });
    try {
      const { page } = opened;
      await openCodes(page, "collections");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    } finally {
      await closeStaffSession(opened);
    }
  });
});
