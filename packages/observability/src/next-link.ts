/**
 * Keeps `next/link` passable as a prop from a Server Component to a client component.
 *
 * The kit's components take the app's link component as a `Link` prop (`<ButtonLink Link={Link}>`),
 * and the apps pass `next/link` from server components. Since Next 16.5 the server build of
 * `next/link` is a plain wrapper function (`next/dist/client/app-dir/link.react-server`, which only
 * warns about `legacyBehavior`), and React refuses to send a function to a client component:
 * "Functions cannot be passed directly to Client Components". In server components this maps
 * `next/link` to the client module that wrapper renders, which React sends as a client reference,
 * as `next/link` was in Next 15. Nothing else changes: the wrapper added a warning for
 * `legacyBehavior`, which the apps do not use.
 */
import { createRequire } from "node:module";

type RuleLike = { issuerLayer?: string; resolve?: { alias?: Record<string, string> } };

/** The layer Next compiles Server Components in (`WEBPACK_LAYERS.reactServerComponents`). */
const SERVER_COMPONENTS_LAYER = "rsc";

/** The file `next/link` resolves to: Next keys its own per-layer alias by this path. */
function nextLinkFile(): string {
  return createRequire(import.meta.url).resolve("next/link");
}

export function keepNextLinkPassable(
  config: { module?: { rules?: unknown[] } },
  { isServer }: { isServer: boolean },
): void {
  if (!isServer) return;
  config.module = config.module ?? {};
  config.module.rules = config.module.rules ?? [];
  const rule: RuleLike = {
    issuerLayer: SERVER_COMPONENTS_LAYER,
    resolve: { alias: { [nextLinkFile()]: "next/dist/client/app-dir/link" } },
  };
  config.module.rules.push(rule);
}
