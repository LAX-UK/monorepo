import { test } from "@playwright/test";
import { shootPage } from "../../../scripts/radius-shots/shoot";
import { accountAuthState } from "./helpers/account-auth-state";

test.setTimeout(300_000);
const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3040";
test.use({ storageState: accountAuthState.collector });

test("account dashboard", async ({ page }) => {
  await shootPage(page, origin, "account-dashboard", "/");
});
