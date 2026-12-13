import { INLINE_LINK } from "@/lib/marketing/chrome";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/** The invitation for signed-out visitors: one quiet line under the page title. */
export function SalesSignInLine() {
  return (
    <p className="font-body text-sm text-on-surface-variant" data-testid="sales-sign-in-line">
      Create a free account to bid.{" "}
      <Link href="/register" className={cn(INLINE_LINK)}>
        Register
      </Link>{" "}
      or{" "}
      <Link href="/login" className={cn(INLINE_LINK)}>
        sign in
      </Link>
      .
    </p>
  );
}
