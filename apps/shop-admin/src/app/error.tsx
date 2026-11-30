"use client";

import {
  ROOT_ERROR_COPY,
  RootErrorPanel,
  type RootErrorProps,
} from "@/components/root-error/root-error-panel.client";

/**
 * Catches what `(staff)/error.tsx` cannot: a failure in the staff layout itself, such as the
 * session service being down. The root layout still renders, so the staff theme and fonts apply.
 * The tab title says the same as the page, not the title of the page that failed.
 */
export default function RootError(props: RootErrorProps) {
  return (
    <>
      <title>{ROOT_ERROR_COPY.title}</title>
      <RootErrorPanel {...props} />
    </>
  );
}
