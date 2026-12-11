import type * as React from "react";
import { ButtonLink } from "./button-link.js";
import { Button } from "./button.js";
import { EmptyStateFrame, type EmptyStateFrameProps } from "./empty-state-frame.js";

/**
 * The one action of an empty state, as a link (`href`) or a button (`onClick`). The kit draws it,
 * so its emphasis follows `context` and cannot be chosen per call.
 */
export type EmptyStateAction = { label: string; icon?: React.ReactNode } & (
  | { href: string; Link?: React.ElementType; onClick?: never }
  | { onClick: () => void; href?: never; Link?: never }
);

/**
 * `page`: the empty state is the page (a basket, orders, "No open bids"), so its action is the
 * page's primary one. `section`: the page already has a primary action in its header, so this one
 * is secondary.
 */
export type EmptyStateContext = "page" | "section";

const ACTION_EMPHASIS = { page: "primary", section: "secondary" } as const;

function ActionButton({
  action,
  context,
}: {
  action: EmptyStateAction;
  context: EmptyStateContext;
}) {
  const variant = ACTION_EMPHASIS[context];
  if (action.href !== undefined) {
    return (
      <ButtonLink
        href={action.href}
        variant={variant}
        icon={action.icon}
        {...(action.Link ? { Link: action.Link } : {})}
      >
        {action.label}
      </ButtonLink>
    );
  }
  return (
    <Button variant={variant} icon={action.icon} onClick={action.onClick}>
      {action.label}
    </Button>
  );
}

export type EmptyStateProps = Omit<EmptyStateFrameProps, "actions"> & {
  /**
   * The state's one action. The kit draws it: primary when the state is the page, secondary when
   * the page already has a primary action (`context`). Use this for every state with one action.
   */
  action?: EmptyStateAction;
  /** Where the state sits, which sets the emphasis of `action`. Page by default. */
  context?: EmptyStateContext;
  /**
   * Your own buttons, for the states that need more than one action or a control the kit does not
   * draw (the primary first, then at most one more). Shown after `action`.
   */
  actions?: React.ReactNode;
};

/**
 * The empty state of the client workspace (the layout is `EmptyStateFrame`), with the one action
 * drawn by the kit so its emphasis follows `context`.
 */
export function EmptyState({ action, context = "page", actions, ...frame }: EmptyStateProps) {
  return (
    <EmptyStateFrame
      {...frame}
      {...(action || actions
        ? {
            actions: (
              <>
                {action ? <ActionButton action={action} context={context} /> : null}
                {actions}
              </>
            ),
          }
        : {})}
    />
  );
}
