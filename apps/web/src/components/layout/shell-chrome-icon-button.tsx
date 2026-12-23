"use client";

import { Button } from "@auction/ui/lax/button";
import { type ButtonHTMLAttributes, type ReactNode, forwardRef } from "react";

export type ShellChromeIconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Accessible name (maps to `aria-label`). */
  label: string;
  children: ReactNode;
};

/** Shell header icon control: the kit's ghost icon button, 44px on touch. */
export const ShellChromeIconButton = forwardRef<HTMLButtonElement, ShellChromeIconButtonProps>(
  function ShellChromeIconButton({ label, children, type = "button", ...rest }, ref) {
    return (
      <Button ref={ref} type={type} variant="ghost" size="icon-md" aria-label={label} {...rest}>
        {children}
      </Button>
    );
  },
);
