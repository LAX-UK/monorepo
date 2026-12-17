import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import type { NoticeTitleElement, NoticeTone } from "./notice.js";

/**
 * The full-width bar form of `Notice` (`NoticeBanner`): a solid fill with no radius or edge, for a
 * state that holds across the whole page (an impersonation bar). A block is the red solid; every
 * other tone is the ink bar, its icon in the tone's own dot colour. Its own module so the
 * `Notice` every page loads does not carry it.
 */
const toneClass = {
  info: { box: "bg-lax-ink text-lax-on-ink", icon: "", Icon: Info },
  success: { box: "bg-lax-ink text-lax-on-ink", icon: "text-lax-success-dot", Icon: CircleCheck },
  warning: {
    box: "bg-lax-ink text-lax-on-ink",
    icon: "text-lax-warning-dot",
    Icon: TriangleAlert,
  },
  danger: { box: "bg-lax-danger-solid text-lax-on-danger", icon: "", Icon: CircleAlert },
} as const;

export type NoticeBannerProps = Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "title" | "role" | "children"
> & {
  tone?: NoticeTone;
  title: React.ReactNode;
  titleAs?: NoticeTitleElement;
  children?: React.ReactNode;
  /** One or two plain buttons or links; they inherit the bar's text colour (not kit `Button`s, whose fills match the ink). */
  actions?: React.ReactNode;
  /** Announce immediately (a block the person must act on). */
  alert?: boolean;
  className?: string;
};

export function NoticeBanner({
  tone = "info",
  title,
  titleAs: TitleElement = "p",
  children,
  actions,
  alert = false,
  className,
  ...rest
}: NoticeBannerProps) {
  const { box, icon, Icon } = toneClass[tone];
  const titleId = React.useId();
  return (
    <div
      {...rest}
      role={alert ? "alert" : "status"}
      aria-labelledby={titleId}
      data-tone={tone}
      data-variant="banner"
      className={cn(
        "flex w-full flex-col gap-3 px-4 py-2 text-lax-ui sm:flex-row sm:items-center",
        box,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 gap-2.5">
        <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", icon)} strokeWidth={1.75} />
        <div className="min-w-0">
          <TitleElement id={titleId} className="font-medium">
            {title}
          </TitleElement>
          {children ? <div className="mt-0.5 opacity-90">{children}</div> : null}
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-3 pl-6 sm:pl-0">{actions}</div>
      ) : null}
    </div>
  );
}
