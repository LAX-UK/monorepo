/**
 * The packages each Next app asks Next to import per symbol (`experimental.optimizePackageImports`).
 * The shared UI barrels export many components and icons; without this, a page that imports one of
 * them pulls the whole barrel (header, carousel, smooth scroll) into its client bundle.
 *
 * One list per app, kept here so the five `next.config.ts` files stay in step. An app lists only
 * the barrels it imports: adding one it never uses changes nothing, and dropping one it does use
 * puts the whole barrel back into its start-up JavaScript (see docs/engineering/route-js-budgets.md).
 */
export const OPTIMIZED_PACKAGE_IMPORTS = {
  web: [
    "lucide-react",
    "@auction/ui",
    "@auction/ui/lax",
    "@auction/ui/time",
    "@auction/marketing-ui",
    "@auction/staff-ui",
  ],
  shop: ["@auction/ui", "@auction/ui/lax", "@auction/marketing-ui"],
  art: ["@auction/ui", "@auction/ui/lax", "@auction/marketing-ui"],
  account: ["@auction/ui", "@auction/ui/lax", "@auction/ui/time", "@auction/marketing-ui"],
  "shop-admin": ["@auction/ui", "@auction/staff-ui"],
} as const satisfies Record<string, readonly string[]>;

export type NextAppName = keyof typeof OPTIMIZED_PACKAGE_IMPORTS;

/** The `optimizePackageImports` list for one app, as a fresh array (Next's config type is mutable). */
export function optimizedPackageImports(app: NextAppName): string[] {
  return [...OPTIMIZED_PACKAGE_IMPORTS[app]];
}
