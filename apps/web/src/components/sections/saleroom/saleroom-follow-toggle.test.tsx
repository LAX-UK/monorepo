import { saleFollowNames } from "@/components/sections/saleroom/sale-follow-names";
import { SaleroomFollowToggle } from "@/components/sections/saleroom/saleroom-follow-toggle";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toggleSaleFollow = vi.fn();
vi.mock("@/lib/data/http/sale-follow.client", () => ({
  toggleSaleFollow: (...args: unknown[]) => toggleSaleFollow(...args),
}));

beforeEach(() => toggleSaleFollow.mockReset());

describe("SaleroomFollowToggle", () => {
  it("sends a visitor to sign in and back to the sale", () => {
    render(
      <SaleroomFollowToggle
        saleId="sale-1"
        initialFollowing={false}
        isAuthenticated={false}
        loginNextPath="/sales/test/sale-1"
        label="Notify me"
      />,
    );
    const link = screen.getByRole("link", { name: "Notify me" });
    expect(link.getAttribute("href")).toContain("next=%2Fsales%2Ftest%2Fsale-1");
  });

  it("follows the sale and then reads Following", async () => {
    toggleSaleFollow.mockResolvedValue(true);
    render(
      <SaleroomFollowToggle
        saleId="sale-1"
        initialFollowing={false}
        isAuthenticated
        loginNextPath="/sales/test/sale-1"
        label="Notify me"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    expect(toggleSaleFollow).toHaveBeenCalledWith("sale-1", false);
    expect(await screen.findByRole("button", { name: "Following" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("stays as it was when following fails", async () => {
    toggleSaleFollow.mockResolvedValue(false);
    render(
      <SaleroomFollowToggle
        saleId="sale-1"
        initialFollowing={false}
        isAuthenticated
        loginNextPath="/sales/test/sale-1"
        label="Notify me"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Notify me" }));
    await waitFor(() => expect(toggleSaleFollow).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Notify me" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("shows the plain bell while a reminder is off, for a visitor too, and the ringing bell once on", async () => {
    toggleSaleFollow.mockResolvedValue(true);
    const props = { saleId: "sale-1", loginNextPath: "/sales/x", label: "Remind me" };
    const visitor = render(
      <SaleroomFollowToggle {...props} initialFollowing={false} isAuthenticated={false} />,
    );
    expect(visitor.container.querySelector(".lucide-bell")).not.toBeNull();
    expect(visitor.container.querySelector(".lucide-bell-ring")).toBeNull();
    visitor.unmount();

    const { container } = render(
      <SaleroomFollowToggle {...props} initialFollowing={false} isAuthenticated />,
    );
    expect(container.querySelector(".lucide-bell")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remind me" }));
    await screen.findByRole("button", { name: "Following" });
    expect(container.querySelector(".lucide-bell-ring")).not.toBeNull();
  });

  it("names the sale it is about when it sits among other sales", async () => {
    toggleSaleFollow.mockResolvedValue(true);
    const props = {
      saleId: "sale-1",
      loginNextPath: "/sales/x",
      label: "Remind me",
      names: saleFollowNames("Remind me", "Winter Evening Sale"),
    };
    const visitor = render(
      <SaleroomFollowToggle {...props} initialFollowing={false} isAuthenticated={false} />,
    );
    expect(screen.getByRole("link", { name: "Remind me about Winter Evening Sale" })).toBeTruthy();
    visitor.unmount();

    render(<SaleroomFollowToggle {...props} initialFollowing={false} isAuthenticated />);
    fireEvent.click(screen.getByRole("button", { name: "Remind me about Winter Evening Sale" }));
    expect(
      await screen.findByRole("button", { name: "Following Winter Evening Sale" }),
    ).toBeTruthy();
  });

  it("takes the look a list asks for", () => {
    render(
      <SaleroomFollowToggle
        saleId="sale-1"
        initialFollowing={false}
        isAuthenticated
        loginNextPath="/sales/x"
        label="Follow sale"
        variant="ghost"
        size="sm"
      />,
    );
    const button = screen.getByRole("button", { name: "Follow sale" });
    expect(button).toHaveClass("h-lax-control-sm");
    expect(button).not.toHaveClass("border");
  });
});
