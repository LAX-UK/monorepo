import type { HostedAuthCapabilities } from "@auction/auth";

type OfferedProducts = NonNullable<HostedAuthCapabilities["offeredProducts"]>;

/**
 * The products the sign-in and sign-up pages describe, from the setting that already says which
 * products this deployment runs (the ones account deletion asks). lax bid is always offered;
 * `shop` stands for lax shop and lax art, which share one API. Unset means every product, as for
 * account deletion (the setting is required only in NODE_ENV=production).
 */
export function offeredHostedProducts(
  deletionProducts: readonly string[] | undefined,
): OfferedProducts {
  if (deletionProducts === undefined) return ["bid", "shop", "art"];
  return deletionProducts.includes("shop") ? ["bid", "shop", "art"] : ["bid"];
}
