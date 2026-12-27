import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import type { NoticeTitleElement, NoticeTone } from "./notice.js";

/**
 * The full-width bar form of `Notice` (`NoticeBanner`): a solid fill with no radius or edge, for a
 * state that holds across the whole page (an impersonation bar). A block is the red solid; every
 * other tone is the ink bar, its icon in the bar's on-ink colour (tone dots are ~2:1 on the dark bar). Its own module so the
 * `Notice` every page loads does not carry it.
 */
const INK = "bg-lax-ink text-lax-on-ink [--lax-focus:var(--lax-on-ink)]";

const toneClass = {
  info: { box: INK, icon: "", Icon: Info },
  success: { box: INK, icon: "", Icon: CircleCheck },
  warning: {
    box: INK,
    icon: "",
    Icon: TriangleAlert,
  },
  // The focus ring is the bar's own on-colour (on-ink for the ink bars): the page's ring colour is under 3:1 on both fills.
  danger: {
    box: "bg-lax-danger-solid text-lax-on-danger [--lax-focus:var(--lax-on-danger)]",
    icon: "",
    Icon: CircleAlert,
  },
} as const;

export type NoticeBannerProps = Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "title" | "role" | "children"
> & {
  /** The bar is already a solid fill, so it has no `inverse` tone. */
  tone?: Exclude<NoticeTone, "inverse">;
  title: React.ReactNode;
  titleAs?: NoticeTitleElement;
  children?: React.ReactNode;
  /**
   * One or two buttons or links. They inherit the bar's text colour, so plain links and buttons
   * need no colour of their own. A kit `Button` or `ButtonLink` is fine when its colours are set for
   * the bar: its default fills match the ink bar, so on the red bar pass the on-danger colours
   * (a light fill with red text, or `variant="link"` in the bar's text colour), as the
   * impersonation bar does.
   */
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
