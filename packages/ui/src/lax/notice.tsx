import { DismissibleNotice } from "./notice-dismissible.js";
import { NoticeView, type NoticeViewProps } from "./notice-view.js";

export type { NoticeTitleElement, NoticeTone } from "./notice-view.js";

export type NoticeProps = NoticeViewProps & {
  /**
   * Adds a 44px close button at the end of the notice. Dismissing hides the notice and moves focus
   * to the next control after it, so the keyboard keeps its place. Use it for a notice the person
   * has read and does not need again (a tip, a result), never for one that blocks the work.
   */
  dismissible?: boolean;
  /** Called once when the notice is dismissed, to remember the choice. */
  onDismiss?: () => void;
  /** The close button's accessible name. "Dismiss" by default. */
  dismissLabel?: string;
};

/**
 * A short message about the page or record, above the work it concerns: why something cannot be
 * done yet, or that the record changed elsewhere. One line of title, an optional line of detail
 * and at most one or two actions on the right. `role="status"` unless `alert` is set, or
 * `role="note"` with `quiet` for text that changes as the person types. A 12px
 * block, like a card: dense for staff, 16px of padding and a 600 title for clients.
 */
export function Notice({ dismissible = false, onDismiss, dismissLabel, ...view }: NoticeProps) {
  if (!dismissible) return <NoticeView {...view} />;
  return (
    <DismissibleNotice
      view={view}
      {...(onDismiss ? { onDismiss } : {})}
      {...(dismissLabel ? { label: dismissLabel } : {})}
    />
  );
}
