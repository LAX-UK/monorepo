/**
 * Writes the email lockup PNGs from the lockup vectors. Run from the repo root after changing the
 * lockup geometry, a product accent or the email layout of a lockup:
 *
 *   pnpm --filter @auction/branding generate:email-logos
 */
import { writeFileSync } from "node:fs";
import { EMAIL_LOGO_DIR, EMAIL_LOGO_RASTERS } from "./email-logo-raster.js";

for (const { fileName, render } of EMAIL_LOGO_RASTERS) {
  writeFileSync(new URL(fileName, EMAIL_LOGO_DIR), await render());
}
