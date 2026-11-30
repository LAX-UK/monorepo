"use client";

import { Button, type ButtonProps, buttonVariants, useReadOnlyView } from "@auction/ui/lax";
import * as React from "react";
import { type StaffPermission, useStaffCan } from "../access/staff-access.js";

/** The LAX system button (`@auction/ui/lax`), at the staff density. */
export const staffButtonVariants = buttonVariants;

export type StaffButtonProps = ButtonProps & {
  /**
   * What the action needs. People who may never take it do not see the button at all; the
   * same rule guards the route behind it.
   */
  requires?: StaffPermission;
  /**
   * The button changes what the view shows: Save, Upload, Remove, "Use a lot photo". Inside a
   * `StaffReadOnly` view (or a read-only `FormPage`) it is left out, so view-only staff see the
   * values as read-only text, not greyed controls (PRM-3). Buttons that only look, such as Copy,
   * Preview or a tab, leave it unset and stay.
   */
  edits?: boolean;
};

/**
 * The shared button. It is left out for people whose role may never take its action
 * (`requires`), and, when it `edits`, inside a read-only view.
 */
export const StaffButton = React.forwardRef<HTMLButtonElement, StaffButtonProps>(
  ({ requires, edits = false, ...props }, ref) => {
    const permitted = useStaffCan(requires);
    const readOnly = useReadOnlyView();
    if (!permitted || (edits && readOnly)) return null;
    return <Button ref={ref} {...props} />;
  },
);
StaffButton.displayName = "StaffButton";
