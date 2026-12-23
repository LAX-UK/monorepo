import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it } from "vitest";
import { Toaster } from "./sonner.js";

describe("Toaster close button (CSW-66)", () => {
  it("is at least 24px, as on the lax toaster", async () => {
    render(<Toaster />);
    act(() => {
      toast("Saved");
    });
    const close = await screen.findByRole("button", { name: /close/i });
    expect(close.className).toContain("size-6!");
  });

  it("keeps a caller's own close-button classes", async () => {
    render(<Toaster toastOptions={{ classNames: { closeButton: "caller-close" } }} />);
    act(() => {
      toast("Saved");
    });
    const close = await screen.findByRole("button", { name: /close/i });
    expect(close.className).toContain("size-6!");
    expect(close.className).toContain("caller-close");
  });
});
