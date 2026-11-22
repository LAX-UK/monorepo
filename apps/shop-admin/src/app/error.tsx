"use client";

import {
  RootErrorPanel,
  type RootErrorProps,
} from "@/components/root-error/root-error-panel.client";

/**
 * Catches what `(staff)/error.tsx` cannot: a failure in the staff layout itself, such as the
 * session service being down. The root layout still renders, so the staff theme and fonts apply.
 */
export default function RootError(props: RootErrorProps) {
  return <RootErrorPanel {...props} />;
}
