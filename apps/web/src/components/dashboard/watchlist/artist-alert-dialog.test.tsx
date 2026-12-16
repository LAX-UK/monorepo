import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArtistAlertDialog } from "./artist-alert-dialog";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const artist = {
  id: "artist-1",
  name: "Ada Lovelace",
  alert: { medium: null, priceMin: null, priceMax: null },
};

function renderDialog() {
  const setAlert = vi.fn().mockResolvedValue({ ok: true });
  render(
    <ArtistAlertDialog
      open
      onOpenChange={() => {}}
      artist={artist}
      onSaved={() => {}}
      client={{ setAlert }}
    />,
  );
  return { setAlert };
}

describe("ArtistAlertDialog", () => {
  it("lists what to fix in a summary beside each field's own error, and does not save", () => {
    const { setAlert } = renderDialog();
    fireEvent.change(screen.getByLabelText(/Lowest estimate/), { target: { value: "lots" } });
    fireEvent.change(screen.getByLabelText(/Highest estimate/), { target: { value: "much" } });
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));

    const summary = screen.getByText("There is a problem").closest("[role='alert']");
    expect(summary).not.toBeNull();
    const links = within(summary as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(screen.getByLabelText(/Lowest estimate/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Highest estimate/)).toHaveAttribute("aria-invalid", "true");
    expect(setAlert).not.toHaveBeenCalled();
  });

  it("shows no summary when the amounts are fine, and saves", () => {
    const { setAlert } = renderDialog();
    fireEvent.change(screen.getByLabelText(/Lowest estimate/), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));

    expect(screen.queryByText("There is a problem")).not.toBeInTheDocument();
    expect(setAlert).toHaveBeenCalledOnce();
  });
});
