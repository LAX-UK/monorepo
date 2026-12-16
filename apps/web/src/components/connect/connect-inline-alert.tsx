"use client";

import { type ConnectErrorKind, connectErrorMessage } from "@/lib/connect/connect-error-copy";
import { Notice } from "@auction/ui/lax/notice";

type Props = {
  kind: ConnectErrorKind;
  /** Raw API or hook error — used for generic/init_failed when provided. */
  detail?: string | null;
  title?: string;
};

export function ConnectInlineAlert({ kind, detail, title }: Props) {
  const message = connectErrorMessage(kind, detail);
  const failed = kind !== "polling_timed_out";

  return (
    <Notice
      tone={failed ? "danger" : "info"}
      alert={failed}
      title={title ?? message}
      titleAs={title ? "h2" : "p"}
    >
      {title ? message : null}
    </Notice>
  );
}
