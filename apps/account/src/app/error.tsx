"use client";

import { AccountFrame } from "@/components/shell/account-frame";
import { Button, EmptyState, TextLink } from "@auction/ui/lax";

/** A client boundary cannot read the session or the product URLs, so it shows the bare shell. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <AccountFrame viewer={null} nav={[]} products={[]} support={null}>
      <EmptyState
        variant="error"
        layout="page"
        illustration="askew"
        headingLevel="h1"
        title="Something went wrong"
        description="We couldn't load LAX Account just now. Please try again in a moment."
        actions={
          <>
            <Button type="button" variant="primary" size="lg" onClick={reset}>
              Try again
            </Button>
            <TextLink href="/" className="inline-flex min-h-11 items-center">
              Back to sign in
            </TextLink>
          </>
        }
      />
    </AccountFrame>
  );
}
