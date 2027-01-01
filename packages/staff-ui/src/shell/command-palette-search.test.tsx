import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import type { StaffCommandSearch } from "./types.js";

// The dialog keeps focus and positioning loops running in jsdom; cmdk itself stays real.
vi.mock("@auction/ui/components/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <dialog open>{children}</dialog> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));

const { CommandPalette } = await import("./command-palette.js");

const ORDER = { id: "orders:1", label: "LAX-S-10482", group: "Orders", href: "/orders/1" };
const PAGE = { id: "nav:/staff", label: "Staff", group: "Go to", href: "/staff" };

function renderPalette(search: StaffCommandSearch, navigate = vi.fn()) {
  render(
    <CommandPalette
      open
      onOpenChange={() => {}}
      commands={[PAGE]}
      search={search}
      navigate={navigate}
    />,
  );
  return { navigate, user: userEvent.setup() };
}

describe("CommandPalette record search", () => {
  it("shows a record matched on something its row does not say, and opens it", async () => {
    const search = vi.fn(async () => [ORDER]);
    const { user, navigate } = renderPalette(search);

    await user.type(screen.getByRole("combobox"), "ada@example.com");
    await user.click(await screen.findByRole("option", { name: /LAX-S-10482/ }));

    expect(search).toHaveBeenLastCalledWith("ada@example.com");
    expect(navigate).toHaveBeenCalledWith("/orders/1");
  });

  it("does not search for a single character", async () => {
    const search = vi.fn(async () => []);
    const { user } = renderPalette(search);

    await user.type(screen.getByRole("combobox"), "a");
    await act(() => new Promise((resolve) => setTimeout(resolve, 250)));

    expect(search).not.toHaveBeenCalled();
  });

  it("says there are no results once the search has answered", async () => {
    const { user } = renderPalette(async () => []);

    await user.type(screen.getByRole("combobox"), "zzzz");

    expect(await screen.findByText("No results for “zzzz”.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says records could not be searched, never 'no results', and can try again", async () => {
    const search = vi
      .fn<StaffCommandSearch>()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue([ORDER]);
    const { user, navigate } = renderPalette(search);

    await user.type(screen.getByRole("combobox"), "10482");
    expect(await screen.findByRole("alert")).toHaveTextContent("Records couldn’t be searched.");
    expect(screen.queryByText(/No results/)).not.toBeInTheDocument();

    screen.getByRole("button", { name: "Try again" }).focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("option", { name: /LAX-S-10482/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
});
