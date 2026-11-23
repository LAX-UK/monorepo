import { Alert, AlertDescription } from "@auction/ui/components/alert";
import { cn } from "@auction/ui/lib/utils";

export function FormBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert
      variant="destructive"
      aria-live="assertive"
      className={cn(
        "items-start border-0 bg-transparent p-0 font-footer-links text-sm text-error shadow-none [&>svg]:hidden [&>svg~*]:pl-0",
      )}
    >
      <AlertDescription className="font-footer-links text-sm text-error">
        {message}
      </AlertDescription>
    </Alert>
  );
}
