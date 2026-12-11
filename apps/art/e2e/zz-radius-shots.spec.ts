import { test } from "@playwright/test";
import { shootPage } from "../../../scripts/radius-shots/shoot";

test.setTimeout(300_000);
const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3050";

test("lax.art pages with panels", async ({ page }) => {
  await shootPage(page, origin, "art-home", "/");
  await shootPage(page, origin, "art-how-to-buy", "/how-to-buy");
  await shootPage(page, origin, "art-legal", "/legal");
});
