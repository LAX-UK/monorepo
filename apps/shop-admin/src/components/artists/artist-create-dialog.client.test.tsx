// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createArtist, push } = vi.hoisted(() => ({ createArtist: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/server/application/admin-artwork-actions.server", () => ({ createArtist }));

import { ArtistCreateDialog } from "./artist-create-dialog.client";

describe("ArtistCreateDialog", () => {
  beforeEach(() => {
    createArtist.mockReset();
    push.mockReset();
  });

  function open() {
    render(<ArtistCreateDialog open onOpenChange={() => undefined} />);
  }

  it("lists what to fix in a summary that takes focus, and the field messages stay", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add artist" }));
    const summary = screen.getByRole("alert");
    expect(summary).toHaveFocus();
    const message = "Enter the artist's name.";
    expect(within(summary).getByRole("link", { name: message })).toBeInTheDocument();
    expect(within(summary).getByRole("link", { name: "Enter the web address slug." })).toBeTruthy();
    // The same sentence stays under its field.
    expect(screen.getAllByText(message)).toHaveLength(2);
    expect(createArtist).not.toHaveBeenCalled();
  });

  it("takes a summary link to its field", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add artist" }));
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("link", { name: "Enter the artist's name." }),
    );
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it("shows no summary until a submit fails", () => {
    open();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
