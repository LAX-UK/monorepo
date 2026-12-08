"use client";

import { AppRouteError } from "@/components/app/app-route-error";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="min-h-[60vh]">
      <AppRouteError error={error} reset={reset} />
    </main>
  );
}
