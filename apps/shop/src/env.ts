import { COOKIE_NAME_PREFIX_PATTERN } from "@auction/identity-contracts/cookie-names";
import { z } from "zod";

const shopEnvSchema = z.object({
  /**
   * Prepended to every cookie name this app sets or reads, so an environment that shares a
   * registrable domain with live never shares a cookie name with it (for example `lax-test-`).
   * Unset on live: names are unchanged. `NEXT_PUBLIC_COOKIE_NAME_PREFIX` is its build-time twin
   * for browser code and must carry the same value.
   */
  COOKIE_NAME_PREFIX: z.string().regex(COOKIE_NAME_PREFIX_PATTERN).optional().or(z.literal("")),
  NEXT_PUBLIC_COOKIE_NAME_PREFIX: z
    .string()
    .regex(COOKIE_NAME_PREFIX_PATTERN)
    .optional()
    .or(z.literal("")),
  SHOP_API_BASE_URL: z.string().url().optional(),
  SHOP_IDENTITY_BASE_URL: z.string().url().optional(),
  /** App Platform private component URL for server-side BFF fetches (avoids ingress hairpin). */
  SHOP_IDENTITY_INTERNAL_BASE_URL: z.string().url().optional(),
  IDENTITY_PUBLIC_BASE_URL: z.string().url().optional(),
  LAX_BID_PUBLIC_URL: z.string().url().optional(),
  LAX_ART_PUBLIC_URL: z.string().url().optional(),
  WEB_ORIGIN: z.string().url().optional(),
  LAX_SHOP_STOREFRONT_URL: z.string().url().optional(),
  SHOP_STOREFRONT_URL: z.string().url().optional(),
  SHOP_IMAGE_REMOTE_HOSTS: z.string().min(1).optional(),
  /** Overrides the host rule in `shop-indexing.ts`; unset means only the launch host is indexable. */
  SHOP_ALLOW_INDEXING: z.enum(["true", "false"]).optional(),
  /** Deployment the image was built for ("test" or "prod"); hides draft policy pages on prod. */
  SHOP_DEPLOY_ENV: z.string().min(1).optional(),
  /**
   * Working days from order to UK delivery ("3-5") and to collection being ready ("2"), as
   * operations commit to them. Checkout shows expected dates only when these are set, so it
   * never promises a time nobody has agreed.
   */
  SHOP_UK_DELIVERY_WORKING_DAYS: z.string().min(1).optional(),
  SHOP_COLLECTION_READY_WORKING_DAYS: z.string().min(1).optional(),
  /**
   * GAP-49 express checkout (Apple Pay, Google Pay and Link on the basket and Details). Off unless
   * set to "true"; with it off no Shop page loads or allows Stripe.js.
   */
  SHOP_EXPRESS_CHECKOUT: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Stripe publishable key for the wallet row (public by design; the same Stripe account as
   * shop-api's secret key). Without a valid `pk_` key the row stays hidden even with the flag on.
   */
  SHOP_STRIPE_PUBLISHABLE_KEY: z.string().min(1).optional(),
});

export type ShopEnv = z.infer<typeof shopEnvSchema>;

export function loadShopEnv(
  source: Readonly<Record<string, string | undefined>> = process.env,
): ShopEnv {
  const parsed = shopEnvSchema.parse({
    SHOP_API_BASE_URL: source.SHOP_API_BASE_URL?.trim() || undefined,
    SHOP_IDENTITY_BASE_URL: source.SHOP_IDENTITY_BASE_URL?.trim() || undefined,
    SHOP_IDENTITY_INTERNAL_BASE_URL: source.SHOP_IDENTITY_INTERNAL_BASE_URL?.trim() || undefined,
    IDENTITY_PUBLIC_BASE_URL: source.IDENTITY_PUBLIC_BASE_URL?.trim() || undefined,
    LAX_BID_PUBLIC_URL: source.LAX_BID_PUBLIC_URL?.trim() || undefined,
    LAX_ART_PUBLIC_URL: source.LAX_ART_PUBLIC_URL?.trim() || undefined,
    WEB_ORIGIN: source.WEB_ORIGIN?.trim() || undefined,
    LAX_SHOP_STOREFRONT_URL: source.LAX_SHOP_STOREFRONT_URL?.trim() || undefined,
    SHOP_STOREFRONT_URL: source.SHOP_STOREFRONT_URL?.trim() || undefined,
    SHOP_IMAGE_REMOTE_HOSTS: source.SHOP_IMAGE_REMOTE_HOSTS?.trim() || undefined,
    SHOP_ALLOW_INDEXING: source.SHOP_ALLOW_INDEXING?.trim() || undefined,
    SHOP_DEPLOY_ENV: source.SHOP_DEPLOY_ENV?.trim() || undefined,
    SHOP_UK_DELIVERY_WORKING_DAYS: source.SHOP_UK_DELIVERY_WORKING_DAYS?.trim() || undefined,
    SHOP_COLLECTION_READY_WORKING_DAYS:
      source.SHOP_COLLECTION_READY_WORKING_DAYS?.trim() || undefined,
    SHOP_EXPRESS_CHECKOUT: source.SHOP_EXPRESS_CHECKOUT?.trim() || undefined,
    SHOP_STRIPE_PUBLISHABLE_KEY: source.SHOP_STRIPE_PUBLISHABLE_KEY?.trim() || undefined,
  });
  const isNextProductionBuild = source.NEXT_PHASE === "phase-production-build";
  const hasBidPublicUrl = Boolean(parsed.LAX_BID_PUBLIC_URL ?? parsed.WEB_ORIGIN);
  if (source.NODE_ENV === "production" && !hasBidPublicUrl && !isNextProductionBuild) {
    throw new Error(
      "LAX_BID_PUBLIC_URL or WEB_ORIGIN is required in production for shop cross-product links.",
    );
  }
  return parsed;
}
