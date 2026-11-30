"use client";

import { MoneyInput as LaxMoneyInput, type MoneyInputProps } from "@auction/ui/lax";
import * as React from "react";

export type { MoneyInputProps } from "@auction/ui/lax";

/**
 * The kit amount field (`@auction/ui/lax` `MoneyInput`) with the staff muted "£". Staff type and
 * read pounds; the form gets whole pence.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>((props, ref) => (
  <LaxMoneyInput ref={ref} currencyClassName="text-staff-muted" {...props} />
));
MoneyInput.displayName = "MoneyInput";
