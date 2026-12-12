// @vitest-environment jsdom
import type { AdminEditionRunDetail } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/application/edition-run-actions.server", () => ({
  saveEditionFacts: vi.fn(),
  correctEditionFacts: vi.fn(),
}));
vi.mock("@/components/artworks/edition-runs/use-print-parties.client", () => ({
  usePrintParties: () => ({ status: "ready", names: [] }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { EditionFactsCard } = await import("./edition-facts-card.client");

const run = {
  spec: { type: "lax_standard" },
  proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
  locks: { sizeAndAllocationLocked: false, factsLocked: false },
  facts: null,
  factsConfirmed: null,
  factsVersion: null,
} as unknown as AdminEditionRunDetail;

function closeTab(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

afterEach(cleanup);

describe("the edition facts card leave guard", () => {
  it("warns before the tab closes once the form has changes", () => {
    render(
      <EditionFactsCard
        artworkId="a-1"
        title="Tide line"
        run={run}
        permissions={{ write: true, correct: false }}
      />,
    );
    expect(closeTab()).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: /I have checked these facts/ }));
    expect(closeTab()).toBe(true);
  });

  it("does not guard a read-only card", () => {
    render(
      <EditionFactsCard
        artworkId="a-1"
        title="Tide line"
        run={run}
        permissions={{ write: false, correct: false }}
      />,
    );
    expect(closeTab()).toBe(false);
  });
});
