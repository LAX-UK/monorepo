import sharp from "sharp";
import type { LaxBrandProduct } from "../src/brand-identity.js";
import {
  EMAIL_LOCKUP_DENSITIES,
  emailLockupFileName,
  emailLockupSvg,
} from "../src/lockup/email-lockup.js";
import { LAX_LOCKUP_DESCRIPTORS } from "../src/lockup/lockup.js";

export const EMAIL_LOGO_DIR = new URL("../../../apps/web/public/email/", import.meta.url);

export type EmailLogoRaster = { fileName: string; render: () => Promise<Buffer> };

/** Every email lockup PNG the repository hosts. */
export const EMAIL_LOGO_RASTERS: readonly EmailLogoRaster[] = (
  Object.keys(LAX_LOCKUP_DESCRIPTORS) as LaxBrandProduct[]
).flatMap((product) =>
  (["light", "dark"] as const).flatMap((scheme) =>
    (Object.keys(EMAIL_LOCKUP_DENSITIES) as (keyof typeof EMAIL_LOCKUP_DENSITIES)[]).map(
      (density) => ({
        fileName: emailLockupFileName(product, scheme, density),
        render: () =>
          sharp(Buffer.from(emailLockupSvg(product, scheme, density)))
            .png({ compressionLevel: 9 })
            .toBuffer(),
      }),
    ),
  ),
);
