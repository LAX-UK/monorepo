"use client";

import { AppRouteError } from "@/components/app/app-route-error";
import { MAIN_ID } from "@auction/ui/lax/skip-link";

export default function TaskError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id={MAIN_ID} tabIndex={-1} className="min-h-[50vh]">
      <AppRouteError error={error} reset={reset} homeHref="/login" homeLabel="Sign in" />
    </main>
  );
}
