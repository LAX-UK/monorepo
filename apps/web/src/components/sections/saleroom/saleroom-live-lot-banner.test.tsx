import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SaleroomLiveLotBanner, type SaleroomLotRef } from "./saleroom-live-lot-banner";

let saleroom: { status: string; currentLotId: string | null } | null = null;
vi.mock("@/lib/context/saleroom-live-provider", () => ({
  useSaleroomLive: () => saleroom,
}));

const LOTS: SaleroomLotRef[] = [
  { id: "lot-8", lotNumber: 8, title: "Estuary", href: "/lot/estuary/lot-8", status: "sold" },
  {
    id: "lot-9",
    lotNumber: 9,
    title: "Harbour at dusk",
    href: "/lot/harbour/lot-9",
    status: "active",
  },
];

// The old utility classes; the kit badge's own CSS-variable fallbacks are not the banner's.
const OLD_TOKENS =
  /\b(?:bg|text|border|ring)-(?:live-red|surface-container|on-surface|outline-variant|cta)/;

describe("SaleroomLiveLotBanner", () => {
  beforeEach(() => {
    saleroom = { status: "live", currentLotId: "lot-9" };
  });

  it("says where the room is, with the lot's title in bold, and links to the lot as plain text", () => {
    const { container } = render(<SaleroomLiveLotBanner lots={LOTS} />);
    expect(screen.getByText("Live now")).toBeInTheDocument();
    expect(container).toHaveTextContent("In the room: lot 9 of 2, Harbour at dusk");
    expect(screen.getByText("Harbour at dusk").tagName).toBe("B");
    const link = screen.getByRole("link", { name: "View lot 9" });
    expect(link).toHaveAttribute("href", "/lot/harbour/lot-9");
    expect(link.className).toMatch(/underline/);
  });

  it.each([
    ["on the block", { status: "live", currentLotId: "lot-9" }],
    ["paused", { status: "paused", currentLotId: "lot-9" }],
    ["between lots", { status: "live", currentLotId: null }],
  ])("uses kit tokens only, %s", (_name, state) => {
    saleroom = state;
    const { container } = render(<SaleroomLiveLotBanner lots={LOTS} />);
    expect(container.innerHTML).not.toMatch(OLD_TOKENS);
    expect(container.firstElementChild).toHaveClass("bg-lax-sunken");
  });

  it("stays out of the way on the lot that is on the block", () => {
    const { container } = render(<SaleroomLiveLotBanner lots={LOTS} viewedLotId="lot-9" />);
    expect(container).toBeEmptyDOMElement();
  });
});
