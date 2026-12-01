import {
  type EmptyStateIllustrationKey,
  resolveEmptyStateIllustration,
} from "@/components/illustrations/empty-state-illustrations";
import { CONTEXT_DEFAULT_ILLUSTRATION, type EmptyStateContext } from "@/lib/ui/empty-state-copy";
import { EmptyState, type EmptyStateProps } from "@auction/ui/lax/empty-state";
import type { ReactNode } from "react";

export type DashboardEmptyStateVariant = "quiet" | "hero";

export type DashboardEmptyStateProps = {
  /** `quiet` sits inside a list's card; `hero` is the whole-page layout. */
  variant?: DashboardEmptyStateVariant;
  title: ReactNode;
  description?: ReactNode;
  /** The primary action, then at most one more. */
  action?: ReactNode;
  /** A glyph for a state with no drawing; shown on the plate in place of the drawing. */
  icon?: ReactNode;
  /** `h1` is for a whole-page state that is the only heading on the page. */
  headingLevel?: "h1" | "h2" | "h3";
  context?: EmptyStateContext;
  illustration?: EmptyStateIllustrationKey;
  className?: string;
};

/** Every state carries a drawing: the caller's, the context's, or the empty frame. */
function resolveIllustrationKey(
  illustration: EmptyStateIllustrationKey | undefined,
  context: EmptyStateContext | undefined,
  hasIcon: boolean,
): EmptyStateIllustrationKey | null {
  if (illustration) return illustration;
  if (context) return CONTEXT_DEFAULT_ILLUSTRATION[context] ?? "frame";
  return hasIcon ? null : "frame";
}

/** Dashboard-scoped empty state on the kit: `quiet` (inline lists) or `hero` (whole-page). */
export function DashboardEmptyState({
  className,
  variant = "quiet",
  icon,
  title,
  description,
  action,
  illustration: illustrationKey,
  headingLevel = "h2",
  context,
}: DashboardEmptyStateProps) {
  const resolvedKey = resolveIllustrationKey(illustrationKey, context, Boolean(icon));
  const props: EmptyStateProps = {
    illustration: resolvedKey ? resolveEmptyStateIllustration(resolvedKey) : "frame",
    title,
    layout: variant === "hero" ? "page" : "inline",
    headingLevel: variant === "hero" ? headingLevel : headingLevel === "h1" ? "h2" : headingLevel,
  };
  if (description) props.description = description;
  if (action) props.actions = action;
  if (className) props.className = className;
  if (!resolvedKey && icon) {
    props.plate = (
      <div className="grid size-full place-items-center bg-lax-paper [&_svg]:size-8">{icon}</div>
    );
  }
  return <EmptyState {...props} />;
}
