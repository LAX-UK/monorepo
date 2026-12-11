import { mkdirSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { VARIANTS } from "../../../scripts/radius-shots/shoot";
import {
  administratorAccount,
  closeStaffSession,
  openStaffPage,
  openStaffSession,
} from "./support/page-session.js";

test.setTimeout(300_000);
const OUT = process.env.SHOTS_DIR ?? "shots";

test("lax admin lists", async ({ browser, baseURL }) => {
  const account = administratorAccount();
  if (!account || !baseURL) throw new Error("no credentials");
  mkdirSync(OUT, { recursive: true });
  for (const v of VARIANTS) {
    const session = await openStaffSession({
      browser,
      baseURL,
      account,
      theme: v.scheme,
      viewport: { width: v.width, height: v.height },
    });
    try {
      for (const [name, p] of [
        ["laxadmin-orders", "/orders"],
        ["laxadmin-clients", "/clients"],
      ] as const) {
        await openStaffPage(session.page, p);
        await session.page.addStyleTag({
          content: "*,*::before,*::after{animation:none!important;transition:none!important}",
        });
        await session.page.waitForTimeout(2000);
        await session.page.screenshot({
          path: path.join(OUT, `${name}-${v.id}.png`),
          fullPage: true,
        });
      }
    } finally {
      await closeStaffSession(session);
    }
  }
});
