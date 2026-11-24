import { AsyncButton } from "@auction/ui/components/loading-button";
import { cn } from "@auction/ui/lib/utils";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { TASK_PRIMARY_BUTTON } from "./task-primary-button";

type AuthSubmitButtonProps = {
  children: ReactNode;
  loading?: boolean;
  loadingLabel?: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">;

export function AuthSubmitButton({
  children,
  loading = false,
  loadingLabel,
  disabled,
  className = "",
  ...rest
}: AuthSubmitButtonProps) {
  return (
    <AsyncButton
      type="submit"
      variant={TASK_PRIMARY_BUTTON.variant}
      size={TASK_PRIMARY_BUTTON.size}
      loading={loading}
      {...(loadingLabel !== undefined && typeof loadingLabel === "string" ? { loadingLabel } : {})}
      disabled={disabled}
      className={cn(TASK_PRIMARY_BUTTON.className, className)}
      {...rest}
    >
      {children}
    </AsyncButton>
  );
}
