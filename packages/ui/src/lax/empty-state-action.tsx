import type * as React from "react";
import { ButtonLink } from "./button-link.js";
import { Button } from "./button.js";
import { EmptyState as BaseEmptyState, type EmptyStateProps as BaseProps } from "./empty-state.js";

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

export type EmptyStateWithActionProps = BaseProps & {
  /**
   * The state's one action. The kit draws it: primary when the state is the page, secondary when
   * the page already has a primary action (`context`). Use this for every state with one action.
   */
  action?: EmptyStateAction;
  /** Where the state sits, which sets the emphasis of `action`. Page by default. */
  context?: EmptyStateContext;
};

/**
 * `EmptyState` with the one-action rule: everything `EmptyState` does (see
 * `@auction/ui/lax/empty-state`), plus `action` drawn by the kit. Import it from
 * `@auction/ui/lax/empty-state-action`. `actions` (your own buttons) still works and is shown after
 * `action`. The `EmptyState` in `@auction/ui/lax/empty-state` and the barrel is the same layout
 * without the action code, for the route error state and pages where every byte of start-up
 * script counts (lax bid home).
 */
export function EmptyStateWithAction({
  action,
  context = "page",
  actions,
  ...frame
}: EmptyStateWithActionProps) {
  return (
    <BaseEmptyState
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
