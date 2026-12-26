import { SaleroomPendingSubmit } from "@/components/admin/saleroom-pending-form";
import { LotOutcomeControls } from "@/features/saleroom/components/clerk-console/lot-outcome-controls";
import { ClerkOfflineContext, isClerkOffline } from "@/features/saleroom/lib/clerk-offline";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/saleroom/lib/clerk-commands.client", () => ({
  LOT_NOT_ON_BLOCK: "lot_not_on_block",
  clerkHammer: vi.fn(async () => ({ ok: true })),
  clerkNoSale: vi.fn(async () => ({ ok: true })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), loading: vi.fn() },
}));

describe("isClerkOffline", () => {
  it("is offline unless the live feed is connected and the browser is online", () => {
    expect(isClerkOffline("connected", true)).toBe(false);
    expect(isClerkOffline("reconnecting", true)).toBe(true);
    expect(isClerkOffline("disconnected", true)).toBe(true);
    expect(isClerkOffline("connected", false)).toBe(true);
  });
});

function Room({ offline, children }: { offline: boolean; children: ReactNode }) {
  return <ClerkOfflineContext.Provider value={offline}>{children}</ClerkOfflineContext.Provider>;
}

describe("commands while the clerk console is offline", () => {
  const advance = (offline: boolean) => (
    <Room offline={offline}>
      <SaleroomPendingSubmit pendingLabel="Advancing…" onRun={async () => ({ ok: true })}>
        Advance next
      </SaleroomPendingSubmit>
    </Room>
  );

  it("disables a command button while offline and re-enables it on reconnect", () => {
    const { rerender } = render(advance(false));
    expect(screen.getByRole("button", { name: "Advance next" })).toBeEnabled();
    rerender(advance(true));
    expect(screen.getByRole("button", { name: "Advance next" })).toBeDisabled();
    rerender(advance(false));
    expect(screen.getByRole("button", { name: "Advance next" })).toBeEnabled();
  });

  it("leaves a command button outside the clerk console untouched", () => {
    render(
      <SaleroomPendingSubmit pendingLabel="Advancing…" onRun={async () => ({ ok: true })}>
        Advance next
      </SaleroomPendingSubmit>,
    );
    expect(screen.getByRole("button", { name: "Advance next" })).toBeEnabled();
  });

  it("holds hammer and pass while offline, and gives them back on reconnect", () => {
    const outcomes = (offline: boolean) => (
      <Room offline={offline}>
        <LotOutcomeControls saleId="sale-1" lotId="lot-1" canHammer />
      </Room>
    );
    const { rerender } = render(outcomes(true));
    expect(screen.getByRole("button", { name: "Hold to hammer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hold to pass" })).toBeDisabled();
    rerender(outcomes(false));
    expect(screen.getByRole("button", { name: "Hold to hammer" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Hold to pass" })).toBeEnabled();
  });
});
