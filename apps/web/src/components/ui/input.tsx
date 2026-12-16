import { TextInput, type TextInputProps } from "@auction/ui/lax/input";
import { cn } from "@auction/ui/lib/utils";

export type UnderlineInputProps = TextInputProps;

/** Admin catalog headline input with larger type. */
export function UnderlineInput({ className, ...props }: UnderlineInputProps) {
  return <TextInput size="lg" className={cn("font-headline text-2xl", className)} {...props} />;
}
