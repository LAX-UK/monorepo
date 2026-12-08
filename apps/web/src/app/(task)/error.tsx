"use client";

import { AppRouteError } from "@/components/app/app-route-error";

export default function TaskError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="min-h-[50vh]">
      <AppRouteError error={error} reset={reset} homeHref="/login" homeLabel="Sign in" />
    </main>
  );
}
