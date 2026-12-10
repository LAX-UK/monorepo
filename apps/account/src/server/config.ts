import { REGISTERED_OIDC_CLIENT_IDS } from "@auction/identity-contracts";
import type { LaxProductId } from "@auction/lax-ecosystem";
import { z } from "zod";
import { parseMediaOrigins } from "../lib/media-origins";

/** The products Account can offer, in the order their names are listed. */
const OFFERED_PRODUCT_IDS = ["bid", "shop", "art"] as const satisfies readonly LaxProductId[];

/**
 * Reads `LAX_ACCOUNT_OFFERED_PRODUCTS`, a comma list such as `bid,shop,art`. Unknown names and a
 * list without `bid` are refused, so a typo can never quietly hide or show a product.
 */
export function parseOfferedProducts(raw: string): LaxProductId[] {
  const names = raw
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  const unknown = names.filter(
    (name) => !(OFFERED_PRODUCT_IDS as readonly string[]).includes(name),
  );
  if (unknown.length > 0) {
    throw new Error(`LAX_ACCOUNT_OFFERED_PRODUCTS names unknown products: ${unknown.join(", ")}`);
  }
  if (!names.includes("bid")) throw new Error("LAX_ACCOUNT_OFFERED_PRODUCTS must include bid");
  return OFFERED_PRODUCT_IDS.filter((id) => names.includes(id));
}

let warnedOfferedProductsUnset = false;

/**
 * Without the explicit setting the products are inferred from the configured API URLs, as
 * before, and the gap is logged once so the setting gets added.
 */
function deriveOfferedProducts(shopApiUrl: string | undefined): LaxProductId[] {
  const derived: LaxProductId[] = shopApiUrl ? ["bid", "shop", "art"] : ["bid"];
  if (!warnedOfferedProductsUnset) {
    warnedOfferedProductsUnset = true;
    console.warn("account_offered_products_unset", { derived: derived.join(",") });
  }
  return derived;
}

/** An offered product with no API to ask is a misconfiguration, so startup fails. */
function assertOfferedProductsHaveApis(
  products: readonly LaxProductId[],
  apis: { bidApiUrl: string | undefined; shopApiUrl: string | undefined },
): void {
  if (products.includes("bid") && !apis.bidApiUrl) {
    throw new Error("lax bid is offered but has no API URL (LAX_BID_API_URL)");
  }
  if ((products.includes("shop") || products.includes("art")) && !apis.shopApiUrl) {
    throw new Error("lax shop or lax art is offered but has no API URL (LAX_SHOP_API_URL)");
  }
}

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  publicOrigin: z.string().url(),
  oidcIssuer: z.string().url(),
  oidcInternalIssuer: z.string().url(),
  oidcClientId: z.string().default(REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB),
  oidcClientSecret: z.string().min(1),
  redisUrl: z.string().min(1),
  sessionEncryptionKey: z.string().min(32),
  sessionTtlSeconds: z.coerce.number().int().min(300).default(604_800),
  bidPublicUrl: z.string().url().optional(),
  shopAdminUrl: z.string().url().optional(),
  shopPublicUrl: z.string().url().optional(),
  laxArtPublicUrl: z.string().url().optional(),
  /** Server-to-server base URLs of the product APIs that answer for a person's portfolio. */
  bidApiUrl: z.string().url().optional(),
  shopApiUrl: z.string().url().optional(),
  /** Origins product images may be shown from; anything else is dropped. */
  mediaOrigins: z.array(z.string()),
  /** The products live in this environment, in display order. lax bid is always one of them. */
  offeredProducts: z.array(z.enum(OFFERED_PRODUCT_IDS)).min(1),
});

export type LaxAccountConfig = z.infer<typeof configSchema>;

export function loadLaxAccountConfig(source: NodeJS.ProcessEnv = process.env): LaxAccountConfig {
  const publicOrigin = (
    source.LAX_ACCOUNT_PUBLIC_ORIGIN ??
    (source.NODE_ENV === "production" ? "https://account.lax.bid" : "http://localhost:3040")
  ).replace(/\/+$/, "");
  const oidcIssuer = (source.OIDC_ISSUER_URL ?? source.NEXT_PUBLIC_AUTH_URL)?.replace(/\/+$/, "");
  if (!oidcIssuer) throw new Error("OIDC_ISSUER_URL is required for account portal");
  const bidApiUrl =
    (source.LAX_BID_API_URL ?? source.INTERNAL_API_URL ?? source.NEXT_PUBLIC_API_URL)
      ?.trim()
      .replace(/\/+$/, "") || undefined;
  const shopApiUrl =
    (source.LAX_SHOP_API_URL ?? source.SHOP_API_BASE_URL)?.trim().replace(/\/+$/, "") || undefined;
  const explicitProducts = source.LAX_ACCOUNT_OFFERED_PRODUCTS?.trim();
  const offeredProducts = explicitProducts
    ? parseOfferedProducts(explicitProducts)
    : deriveOfferedProducts(shopApiUrl);
  if (explicitProducts) assertOfferedProductsHaveApis(offeredProducts, { bidApiUrl, shopApiUrl });
  const parsed = configSchema.safeParse({
    NODE_ENV: source.NODE_ENV ?? "development",
    publicOrigin,
    oidcIssuer,
    oidcInternalIssuer: (source.OIDC_INTERNAL_BASE_URL ?? oidcIssuer).replace(/\/+$/, ""),
    oidcClientId: source.OIDC_CLIENT_ID ?? REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB,
    oidcClientSecret: source.OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB,
    redisUrl: source.REDIS_URL ?? "redis://127.0.0.1:6379",
    sessionEncryptionKey: source.LAX_ACCOUNT_SESSION_ENCRYPTION_KEY,
    sessionTtlSeconds: source.LAX_ACCOUNT_SESSION_TTL_SECONDS ?? "604800",
    bidPublicUrl: source.LAX_BID_PUBLIC_URL?.trim().replace(/\/+$/, "") || undefined,
    shopAdminUrl:
      (source.LAX_SHOP_ADMIN_URL ?? source.SHOP_ADMIN_URL)?.trim().replace(/\/+$/, "") || undefined,
    shopPublicUrl: source.LAX_SHOP_PUBLIC_URL?.trim().replace(/\/+$/, "") || undefined,
    laxArtPublicUrl: source.LAX_ART_PUBLIC_URL?.trim().replace(/\/+$/, "") || undefined,
    bidApiUrl,
    mediaOrigins: parseMediaOrigins(source),
    shopApiUrl,
    offeredProducts,
  });
  if (!parsed.success) {
    console.error(parsed.error.flatten());
    throw new Error("Invalid lax account environment");
  }
  return parsed.data;
}
