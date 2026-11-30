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
 * Gallery print sales in LAX Admin (docs/design/zoho-catalogue-master.md, 2.3) against the running
 * stack: an Administrator records a print sold in the gallery from "Record a sale made outside the
 * shop", once to a walk-in paid in full on the card terminal and once to a client who has not paid
 * in full yet; LAX allocates a print each time, as at checkout. The reserved sale is then paid in
 * full from Orders, filtered to the gallery for reconciliation. The dialog passes axe in both
 * themes and fits a 375px phone.
 *
 * The sales use the fixture listing and client the CI stack seeds
 * (`pnpm --filter @auction/shop-api seed:gallery-sale`), with SHOP_GALLERY_SALES_ENABLED on. In CI
 * a missing fixture fails the run rather than skipping. The Zoho order mirror is not running in
 * this stack: it is covered by the worker's dry-run integration test
 * (gallery-order-mirror.integration.test.ts). Literals rather than imports, so the spec does not
 * load shop-api.
 */

const account = administratorAccount();
/** The seeded fixtures (apps/shop-api/src/infrastructure/seed/gallery-sale-e2e-seed.ts). */
const FIXTURE_PRINT = "Gallery fixture print";
const FIXTURE_CLIENT = "Gallery Fixture Client";
const SALES_PATH = "/third-party-sales";
const GALLERY_ORDERS_PATH = "/orders?channel=gallery";

async function openDialog(page: Page) {
  await openStaffPage(page, SALES_PATH);
  await page.getByRole("button", { name: "Record sale" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Record a sale made outside the shop" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function choosePrint(page: Page, dialog: ReturnType<Page["getByRole"]>) {
  await dialog.getByRole("combobox", { name: "Print" }).click();
  await page.getByPlaceholder("Search by title or artist").last().fill(FIXTURE_PRINT);
  const option = page.getByRole("option", { name: new RegExp(FIXTURE_PRINT) });
  await option
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => undefined);
  if ((await option.count()) === 0) {
    if (process.env.CI) {
      throw new Error(
        "The gallery fixture print is missing: the CI stack must run seed:gallery-sale.",
      );
    }
    test.skip(true, "No gallery fixture print here (run seed:gallery-sale).");
  }
  await option.first().click();
}

/** Skips (or fails in CI) when the stack has gallery sales off: the dialog has no choice then. */
async function requireGallerySales(page: Page) {
  await openStaffPage(page, SALES_PATH);
  await page.getByRole("button", { name: "Record sale" }).first().click();
  const offered = await page
    .getByRole("dialog", { name: "Record a sale made outside the shop" })
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  await page.keyboard.press("Escape");
  if (offered) return;
  if (process.env.CI) throw new Error("SHOP_GALLERY_SALES_ENABLED is off on the CI stack.");
  test.skip(true, "Gallery sales are off here (SHOP_GALLERY_SALES_ENABLED).");
}

test.describe("LAX Admin gallery print sales @a11y", () => {
  test.setTimeout(180_000);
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

  test("records a walk-in sale paid on the card terminal, with no client", async ({
    browser,
    baseURL,
  }) => {
    const opened = await session(browser, baseURL, "light");
    try {
      const { page } = opened;
      await requireGallerySales(page);
      const dialog = await openDialog(page);
      await expect(dialog.getByRole("radio", { name: /Sold by LAX in the gallery/ })).toBeChecked();

      // Every unanswered question is listed in the summary and beside its field.
      await dialog.getByRole("button", { name: "Record gallery sale" }).click();
      await expect(dialog.getByRole("alert")).toContainText("Choose the print that was sold.");
      await expect(dialog.getByText("Say whether the buyer has paid in full.")).toHaveCount(2);

      await choosePrint(page, dialog);
      await dialog.getByLabel("Amount the buyer pays").fill("450");
      await dialog.getByRole("radio", { name: "New Cavendish Street" }).click();
      await dialog.getByRole("radio", { name: /Yes, paid in full/ }).click();
      await dialog.getByRole("radio", { name: "Card terminal" }).click();
      await dialog.getByLabel("Terminal receipt number").fill("E2E-T-0001");
      await dialog.getByRole("button", { name: "Record gallery sale" }).click();

      await expect(page.getByText(/Gallery sale LAX-S-\d+ recorded: print .+ sold/)).toBeVisible();
      await expect(dialog).toBeHidden();

      // The reconciliation view: gallery orders paid on the terminal, with the reference.
      await openStaffPage(page, `${GALLERY_ORDERS_PATH}&payment=card_terminal`);
      await expect(page.getByText("Card terminal · E2E-T-0001").first()).toBeVisible();
    } finally {
      await closeStaffSession(opened);
    }
  });

  test("reserves a print for a client, then records the full payment from Orders", async ({
    browser,
    baseURL,
  }) => {
    const opened = await session(browser, baseURL, "light");
    try {
      const { page } = opened;
      await requireGallerySales(page);
      const dialog = await openDialog(page);
      await choosePrint(page, dialog);
      await dialog.getByLabel("Amount the buyer pays").fill("450");
      await dialog.getByRole("combobox", { name: /Client/ }).click();
      await page.getByPlaceholder("Search by name or email").last().fill(FIXTURE_CLIENT);
      await page
        .getByRole("option", { name: new RegExp(FIXTURE_CLIENT) })
        .first()
        .click();
      await dialog.getByRole("radio", { name: "Brunswick" }).click();
      await dialog.getByRole("radio", { name: /Not yet/ }).click();
      await expect(dialog.getByRole("radio", { name: "Card terminal" })).toHaveCount(0);
      await dialog.getByRole("button", { name: "Record gallery sale" }).click();
      const toast = page.getByText(
        /Gallery sale (LAX-S-\d+) recorded: .+ reserved until paid in full/,
      );
      await expect(toast).toBeVisible();
      const reference = (await toast.textContent())?.match(/LAX-S-\d+/)?.[0] ?? "";

      await openStaffPage(page, `${GALLERY_ORDERS_PATH}&q=${encodeURIComponent(reference)}`);
      const row = page.getByRole("row").filter({ hasText: reference });
      await expect(row.getByText("Reserved", { exact: true })).toBeVisible();
      await expect(row.getByText("Reserved today")).toBeVisible();
      await expect(row.getByText(FIXTURE_CLIENT)).toBeVisible();
      await row.getByRole("button", { name: /Actions for order/ }).click();
      await page.getByRole("menuitem", { name: "Record full payment…" }).click();
      const pay = page.getByRole("dialog", { name: `Record full payment for ${reference}` });
      await pay.getByRole("radio", { name: "Bank transfer" }).click();
      await pay.getByRole("button", { name: "Record full payment" }).click();
      await expect(pay.getByText(/Enter the transfer reference/).first()).toBeVisible();
      await pay.getByLabel("Transfer reference").fill("E2E-BT-0001");
      await pay.getByRole("button", { name: "Record full payment" }).click();
      await expect(
        page.getByText(new RegExp(`Gallery sale ${reference} recorded: .+ sold`)),
      ).toBeVisible();
    } finally {
      await closeStaffSession(opened);
    }
  });

  for (const theme of ["light", "dark"] as const) {
    test(`the dialog passes axe in ${theme}`, async ({ browser, baseURL }) => {
      const opened = await session(browser, baseURL, theme);
      try {
        const { page } = opened;
        await requireGallerySales(page);
        const dialog = await openDialog(page);
        await dialog.getByRole("button", { name: "Record gallery sale" }).click();
        await expect(dialog.getByRole("alert")).toBeVisible();
        await expectNoSeriousAxeViolations(page, SALES_PATH);
      } finally {
        await closeStaffSession(opened);
      }
    });
  }

  test("the dialog fits a 375px phone", async ({ browser, baseURL }) => {
    const opened = await session(browser, baseURL, "light", { width: 375, height: 812 });
    try {
      const { page } = opened;
      await requireGallerySales(page);
      const dialog = await openDialog(page);
      await dialog.getByRole("radio", { name: /Yes, paid in full/ }).click();
      await dialog.getByRole("radio", { name: "Card terminal" }).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const box = await dialog.boundingBox();
      expect(box?.width ?? 0).toBeLessThanOrEqual(375);
    } finally {
      await closeStaffSession(opened);
    }
  });
});
