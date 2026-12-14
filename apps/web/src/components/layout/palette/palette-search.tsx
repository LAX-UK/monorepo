"use client";

import { CommandInput } from "@auction/ui/components/command";

type PaletteVariant = "marketing" | "dashboard";

const PLACEHOLDERS: Record<PaletteVariant, string> = {
  marketing: "Search lots…",
  dashboard: "Search your account…",
};

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  variant?: PaletteVariant;
};

export function PaletteSearch({ value, onValueChange, variant = "marketing" }: Props) {
  return (
    <div className="border-b border-border-hairline px-1">
      <CommandInput
        value={value}
        onValueChange={onValueChange}
        placeholder={PLACEHOLDERS[variant]}
        className="h-11 border-0 font-body text-sm shadow-none focus-visible:ring-0"
      />
    </div>
  );
}
