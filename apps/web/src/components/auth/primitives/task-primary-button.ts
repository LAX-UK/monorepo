import type { ButtonProps } from "@auction/ui/components/button";

/**
 * The main action on a task page (verify email, activate, unsubscribe, account suspended): the
 * shared primary at 44px in the interface face, full width, the same as hosted sign-in and LAX
 * Account, so the button does not jump in size or face partway through a journey (CSW-25).
 */
export const TASK_PRIMARY_BUTTON = {
  variant: "cta",
  size: "lg",
  className: "w-full",
} as const satisfies Pick<ButtonProps, "variant" | "size" | "className">;
