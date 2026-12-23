import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { e2eEnabled, e2eSkipReason, seededHybridSaleId } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { ORGANISATION_JOURNEY_NAMES, openAs } from "./helpers/organisation-journeys";

/**
 * Plan B-01 and A-07: a buyer agent asks to register for a sale, the request waits as pending, staff
 * approve it from the sale's Registrations page, and the buyer's own registration then reads as
 * approved. The buyer's request goes straight to the BFF; the "Register to bid" form on the sale
 * page (the B-01 entry point) stays a manual check, as do the reject path and bid limits.
 *
 * It runs on the seeded hybrid sale, which holds no registration for this buyer, and removes the
 * buyer's rows for it afterwards. The registration notice email stays a manual check (no mailbox).
 */

const { approved: NORTHBANK } = ORGANISATION_JOURNEY_NAMES;

/** Removes whatever registrations the seeded buyer agent's organisation holds on the sale. */
async function clearRegistrations(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query(
      `delete from sale_registration r using legal_entity le
        where r.sale_id = $1 and r.buyer_legal_entity_id = le.id and le.display_name = $2`,
      [seededHybridSaleId, NORTHBANK],
    );
  } finally {
    await db.end();
  }
}

/** The statuses of the organisation's registrations on the sale, read where they are kept. */
async function registrationStatuses(): Promise<string[]> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const rows = await db.query<{ status: string }>(
      `select r.status from sale_registration r join legal_entity le on le.id = r.buyer_legal_entity_id
        where r.sale_id = $1 and le.display_name = $2`,
      [seededHybridSaleId, NORTHBANK],
    );
    return rows.rows.map((row) => row.status);
  } finally {
    await db.end();
  }
}

test.describe("registering to bid and approval @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.skip(!process.env.DATABASE_URL, "Set DATABASE_URL: the journey removes its own rows.");
  test.beforeEach(clearRegistrations);
  test.afterEach(clearRegistrations);

  test("a request is pending, staff approve it, and the buyer reads it as approved (B-01, A-07)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    const origin = new URL(baseURL ?? "http://localhost:3000").origin;
    // Registration is for a buyer agent bidding for an organisation; personal accounts bid freely.
    const agent = await openAs(browser, roleAuthState.orgBuyerAgent, NORTHBANK, baseURL);
    const buyerContext = agent.context;
    const staffContext = await browser.newContext({
      storageState: roleAuthState.staff,
      baseURL: origin,
    });
    try {
      const buyer = agent.page;
      const staff = await staffContext.newPage();

      await test.step("the buyer's request reaches the BFF (not the sale page form) and is pending", async () => {
        const res = await buyer.request.post(`/api/bff/sales/${seededHybridSaleId}/register`, {
          headers: {
            origin,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
            "x-legal-entity-id": agent.organisation.id,
          },
          data: { buyerLegalEntityId: agent.organisation.id },
        });
        expect(res.status(), await res.text()).toBe(201);
        expect(await registrationStatuses()).toEqual(["pending"]);
      });

      await test.step("staff see the request on the Registrations page and approve it", async () => {
        await staff.goto(`/admin/sales/${seededHybridSaleId}/registrations`, {
          waitUntil: "domcontentloaded",
        });
        const row = staff.getByRole("row").filter({ hasText: NORTHBANK });
        await expect(row).toBeVisible({ timeout: 30_000 });
        await expect(row).toContainText(/pending/i);
        await row.getByRole("button", { name: /^Actions for / }).click();
        await staff.getByRole("menuitem", { name: /^approve/i }).click();
        const confirm = staff.getByRole("alertdialog").or(staff.getByRole("dialog"));
        await confirm.getByRole("button", { name: /^approve$/i }).click();
      });

      await test.step("the registration now reads as approved", async () => {
        await expect.poll(registrationStatuses, { timeout: 20_000 }).toEqual(["approved"]);
      });
    } finally {
      await buyerContext.close();
      await staffContext.close();
    }
  });
});
