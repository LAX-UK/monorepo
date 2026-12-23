"use client";

import { SortMenu, type SortOption } from "@auction/ui/lax/list-toolbar";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

type PendingNavigation = {
  pending: boolean;
  navigate: (href: string) => void;
};

function useRouterNavigation(): PendingNavigation {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return {
    pending,
    navigate: (href) => startTransition(() => router.push(href, { scroll: false })),
  };
}

/** The address a sort choice leads to: the param set (or removed for the default), others kept. */
export function sortHref({
  pathname,
  searchParams,
  param,
  value,
  defaultValue,
  resetParams,
  clearParams,
}: {
  pathname: string;
  searchParams: URLSearchParams;
  param: string;
  value: string;
  defaultValue: string;
  resetParams?: Record<string, string> | undefined;
  clearParams?: readonly string[] | undefined;
}): string {
  const next = new URLSearchParams(searchParams);
  for (const [key, reset] of Object.entries(resetParams ?? {})) next.set(key, reset);
  for (const key of clearParams ?? []) next.delete(key);
  if (value === defaultValue) next.delete(param);
  else next.set(param, value);
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export type UrlSortMenuProps<T extends string> = {
  /** The search param that holds the order. */
  param: string;
  options: readonly SortOption<T>[];
  /** The order when the param is absent; choosing it removes the param. */
  defaultValue: T;
  /** Params to set when the order changes (e.g. back to the first page). */
  resetParams?: Record<string, string>;
  /** Params to remove when the order changes (e.g. pagination). */
  clearParams?: readonly string[];
  /** Share a page's own pending navigation instead of a local transition. */
  usePendingNavigation?: () => PendingNavigation;
  autoFocus?: boolean;
  autoOpen?: boolean;
};

/**
 * The public lists' sort: the kit's `SortMenu` with its choice kept in the address, so every
 * list sorts with one control, one height and one menu. `autoFocus` and `autoOpen` carry focus and
 * a press over from the stand-in it replaces.
 */
export function UrlSortMenu<T extends string>({
  param,
  options,
  defaultValue,
  resetParams,
  clearParams,
  usePendingNavigation = useRouterNavigation,
  autoFocus,
  autoOpen,
}: UrlSortMenuProps<T>) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const { pending, navigate } = usePendingNavigation();
  const raw = searchParams?.get(param);
  const value = options.find((option) => option.value === raw)?.value ?? defaultValue;

  return (
    <SortMenu
      value={value}
      options={options}
      busy={pending}
      {...(autoFocus === undefined ? {} : { autoFocus })}
      {...(autoOpen === undefined ? {} : { defaultOpen: autoOpen })}
      onValueChange={(next) =>
        navigate(
          sortHref({
            pathname,
            searchParams: new URLSearchParams(searchParams?.toString() ?? ""),
            param,
            value: next,
            defaultValue,
            resetParams,
            clearParams,
          }),
        )
      }
    />
  );
}
