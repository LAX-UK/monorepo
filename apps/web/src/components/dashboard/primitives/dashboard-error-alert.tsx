import { Notice, type NoticeTitleElement } from "@auction/ui/lax/notice";
import type { ReactNode } from "react";

export type DashboardErrorAlertProps = {
  /** What failed, in the surface's own words: "Your documents couldn't be loaded". */
  title: string;
  /**
   * The title's heading level where the alert sits: h2 directly under the page title (the
   * default), h3 inside a section that has its own h2. Never skip a level.
   */
  headingLevel?: Exclude<NoticeTitleElement, "p">;
  message: string;
  /** Optional retry control (e.g. `<form action={...}>` or client button). */
  children?: ReactNode;
  role?: "alert" | "status";
  "aria-live"?: "polite" | "assertive" | "off";
};

/**
 * Inline recoverable error for dashboard slices (SSR + client): the kit's danger notice, with the
 * retry control under the explanation. Announced as an alert unless the caller asks for a status.
 */
export function DashboardErrorAlert({
  title,
  headingLevel = "h2",
  message,
  children,
  role = "alert",
  "aria-live": ariaLive,
}: DashboardErrorAlertProps) {
  return (
    <Notice
      tone="danger"
      alert={role === "alert"}
      title={title}
      titleAs={headingLevel}
      {...(ariaLive ? { "aria-live": ariaLive } : {})}
    >
      <div className="flex flex-col gap-3">
        <span>{message}</span>
        {children}
      </div>
    </Notice>
  );
}
