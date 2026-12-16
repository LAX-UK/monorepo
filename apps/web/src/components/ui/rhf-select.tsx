"use client";

import { FormControl } from "@auction/ui/components/form";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { useMemo } from "react";

export type RhfSelectOption = { value: string; label: string };

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
  options: RhfSelectOption[];
  triggerClassName?: string;
  /** Explicit trigger id so a `FormLabel htmlFor` can associate with it. */
  id?: string;
};

/** Native select wired for react-hook-form `FormField` + `FormItem`. Includes `FormControl` around the control. */
export function RhfSelect({
  value,
  onValueChange,
  onBlur,
  disabled = false,
  placeholder,
  options,
  triggerClassName,
  id,
}: Props) {
  const withPlaceholder = useMemo(
    () => (placeholder ? [{ value: "", label: placeholder }, ...options] : options),
    [options, placeholder],
  );
  return (
    <FormControl>
      <NativeSelect
        value={value}
        options={withPlaceholder}
        disabled={disabled}
        onBlur={onBlur}
        onValueChange={(next) => {
          if (next.length > 0) onValueChange(next);
        }}
        {...(triggerClassName ? { className: triggerClassName } : {})}
        {...(id ? { id } : {})}
      />
    </FormControl>
  );
}
