import type { ListScreenId } from "@/lib/list-screens";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { ListLoading } from "./list-loading";

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * The query string as one stable string: keys in order, a repeated key's values in order, so
 * `?a=1&b=2` and `?b=2&a=1` are one list state and a changed filter, sort or page is another.
 */
export function listStateKey(params: SearchParams): string {
  return Object.keys(params)
    .sort()
    .map((name) => {
      const value = params[name];
      return `${name}=${Array.isArray(value) ? value.join(",") : (value ?? "")}`;
    })
    .join("&");
}

/**
 * A LAX Admin list's loading screen: its page draws the list body under this boundary, and the
 * boundary's fallback is the list's skeleton (`@/lib/list-screens`: its title, columns and final
 * height), so nothing moves when the rows arrive.
 *
 * The boundary is keyed by the list's state (its serialised `searchParams`). A filter, sort or
 * "Next page" is a query-only navigation, and a boundary that stays on screen across it can lose
 * its retry on the React build bundled in Next 15.5 and never commit (see
 * `query-navigation-routes.test.ts`). A new key mounts a fresh boundary each time, which shows its
 * fallback and then its rows, so the page changes and cannot stick.
 *
 * It is a server component with no client import, and the page has no `loading.tsx`, so it adds
 * no JavaScript to the route (docs/design/motion-coverage.md, MC7; MO14).
 */
export function ListBoundary({
  screen,
  searchParams,
  children,
}: {
  screen: ListScreenId;
  searchParams: SearchParams;
  children: ReactNode;
}) {
  return (
    <Suspense key={listStateKey(searchParams)} fallback={<ListLoading screen={screen} />}>
      {children}
    </Suspense>
  );
}
