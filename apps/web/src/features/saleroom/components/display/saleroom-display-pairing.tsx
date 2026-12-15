"use client";

import type { SaleroomDisplayPairingStart } from "@auction/types";
import { Button } from "@auction/ui/lax/button";

type Props = {
  saleId: string;
  start: SaleroomDisplayPairingStart | null;
  phase: "idle" | "starting" | "waiting" | "expired" | "error";
  message?: string | undefined;
  onBegin: () => void;
};

export function SaleroomDisplayPairing({ saleId, start, phase, message, onBegin }: Props) {
  const approveUrl = `/admin/saleroom/${saleId}`;

  return (
    <div
      data-lax-scheme="dark"
      className="flex min-h-dvh flex-col items-center justify-center bg-lax-canvas px-6 text-lax-fg"
    >
      {phase === "waiting" && start ? (
        <div className="max-w-lg text-center">
          <p className="text-sm text-lax-subtle">Connect this display</p>
          <p className="mt-6 text-6xl font-bold tracking-[0.35em]">{start.userCode}</p>
          <p className="mt-6 text-lg text-lax-muted">
            Ask staff to enter this code in the clerk console for sale{" "}
            <span className="font-mono text-lax-fg">{saleId.slice(0, 8)}…</span>
          </p>
          <p className="mt-4 text-sm text-lax-subtle">
            Clerk console:{" "}
            <a href={approveUrl} className="underline underline-offset-4">
              Open saleroom
            </a>
          </p>
          <p className="mt-8 animate-pulse text-sm text-lax-subtle">Waiting for approval…</p>
        </div>
      ) : phase === "expired" ? (
        <div className="text-center">
          <p className="text-2xl">Pairing code expired</p>
          <Button type="button" variant="secondary" size="lg" onClick={onBegin} className="mt-6">
            Try again
          </Button>
        </div>
      ) : phase === "error" ? (
        <div className="text-center">
          <p className="text-2xl text-lax-danger-fg">{message ?? "Something went wrong"}</p>
          <Button type="button" variant="secondary" size="lg" onClick={onBegin} className="mt-6">
            Retry
          </Button>
        </div>
      ) : (
        <div className="text-center">
          <p className="text-3xl font-light">Venue display</p>
          <p className="mt-3 text-lax-subtle">Pair this screen with the clerk console</p>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={onBegin}
            disabled={phase === "starting"}
            className="mt-8"
          >
            {phase === "starting" ? "Starting…" : "Connect display"}
          </Button>
        </div>
      )}
    </div>
  );
}
