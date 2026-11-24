import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.fn(() => "/");
vi.mock("next/navigation", () => ({ usePathname: () => pathname() }));
vi.mock("@auction/ui/lax/toaster", () => ({
  Toaster: ({ density, mobileOffset }: { density: string; mobileOffset?: { bottom?: string } }) => (
    <div
      data-testid="lax-toaster"
      data-density={density}
      data-bottom-offset={mobileOffset?.bottom ?? ""}
    />
  ),
}));

import { ToasterHost as Toaster } from "./toaster-host";

describe("ToasterHost", () => {
  beforeEach(() => pathname.mockReset());

  it("hosts public pages' toasts on the LAX system toast, at the client density", () => {
    pathname.mockReturnValue("/lots");
    const { getByTestId } = render(<Toaster />);
    expect(getByTestId("lax-toaster")).toHaveAttribute("data-density", "client");
  });

  it("keeps a public toast above the docked tab bar on a phone", () => {
    pathname.mockReturnValue("/sales");
    const { getByTestId } = render(<Toaster />);
    expect(getByTestId("lax-toaster").getAttribute("data-bottom-offset")).toContain(
      "--lax-bottom-bar-space",
    );
  });

  it("hosts the client workspace's toasts on the same LAX system toast", () => {
    pathname.mockReturnValue("/selling/consignments");
    const { getByTestId } = render(<Toaster />);
    expect(getByTestId("lax-toaster")).toHaveAttribute("data-density", "client");
  });

  it("keeps a workspace toast above the phone tab bar", () => {
    pathname.mockReturnValue("/selling/consignments");
    const { getByTestId } = render(<Toaster />);
    expect(getByTestId("lax-toaster").getAttribute("data-bottom-offset")).toContain(
      "--bottom-nav-height",
    );
  });

  it("leaves admin pages to the staff toaster, so a toast shows once", () => {
    pathname.mockReturnValue("/admin/payments");
    const { queryByTestId } = render(<Toaster />);
    expect(queryByTestId("lax-toaster")).toBeNull();
  });
});
