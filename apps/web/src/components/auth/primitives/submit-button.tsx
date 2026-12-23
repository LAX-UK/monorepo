import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { TASK_PRIMARY_BUTTON } from "./task-primary-button";

type AuthSubmitButtonProps = {
  children: ReactNode;
  loading?: boolean;
  /** Replaces the label while loading, only where the idle label would mislead ("Saving…"). */
  loadingLabel?: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">;

export function AuthSubmitButton({
  children,
  loading = false,
  loadingLabel,
  className = "",
  ...rest
}: AuthSubmitButtonProps) {
  return (
    <Button
      type="submit"
      variant={TASK_PRIMARY_BUTTON.variant}
      size={TASK_PRIMARY_BUTTON.size}
      loading={loading}
      className={cn(TASK_PRIMARY_BUTTON.className, className)}
      {...rest}
    >
      {loading && loadingLabel !== undefined ? loadingLabel : children}
    </Button>
  );
}
