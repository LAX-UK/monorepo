import { cn } from "@auction/ui/lib/utils";
import type { HTMLAttributes } from "react";

export type KbdHintProps = HTMLAttributes<HTMLElement>;

/** Keyboard shortcut chip for search / command palette affordances. */
export function KbdHint({ className, children, ...rest }: KbdHintProps) {
  return (
    <kbd
      className={cn(
        "pointer-coarse:hidden rounded border border-lax-control-edge bg-transparent px-1.5 py-0.5 font-mono text-xs font-medium text-lax-fg transition-colors duration-300 motion-reduce:transition-none dark:border-outline-variant/50 dark:text-on-surface sm:inline",
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}

/** Muted chip variant used inside command palette body copy. */
export function KbdHintMuted({ className, children, ...rest }: KbdHintProps) {
  return (
    <kbd
      className={cn(
        "rounded border border-outline-variant/30 bg-surface-container-high px-1.5 py-0.5 font-mono text-xs",
        className,
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}
