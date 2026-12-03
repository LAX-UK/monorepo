import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import { MarketingPromptDialog } from "./marketing-prompt-dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/search",
  useSearchParams: () => new URLSearchParams("q=modern"),
}));

vi.mock("next/image", () => ({
  default: ({
    alt: _alt,
    fill: _fill,
    sizes: _sizes,
    loading: _loading,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    sizes?: string;
    loading?: string;
  }) => <img {...props} alt="Prompt artwork" />,
}));

describe("MarketingPromptDialog", () => {
  it("renders the selling variant with the authenticated intake destination", () => {
    const onCta = vi.fn();
    render(
      <MarketingPromptDialog
        open
        variant="selling"
        isAuthenticated
        onDismiss={vi.fn()}
        onCta={onCta}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Have something special to sell?" }),
    ).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: "Explore selling" });
    expect(cta).toHaveAttribute("href", "/selling/new");
    cta.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(cta);
    expect(onCta).toHaveBeenCalledOnce();
  });

  it("preserves selling intent for guest registration", () => {
    render(
      <MarketingPromptDialog
        open
        variant="selling"
        isAuthenticated={false}
        onDismiss={vi.fn()}
        onCta={vi.fn()}
      />,
    );

    expect(screen.getByRole("link", { name: "Explore selling" })).toHaveAttribute(
      "href",
      "/register?next=%2Fselling%2Fnew&intent=sell",
    );
  });

  it("preserves the current safe path for signup and sign-in", () => {
    render(
      <MarketingPromptDialog
        open
        variant="signup"
        isAuthenticated={false}
        onDismiss={vi.fn()}
        onCta={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Discover art worth collecting" }),
    ).toHaveAccessibleDescription(/discover exceptional art/i);
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/api/auth/login?next=%2Fsearch%3Fq%3Dmodern&intent=signup",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/api/auth/login?next=%2Fsearch%3Fq%3Dmodern",
    );
  });

  it("dismisses from the close control, Escape, and backdrop", async () => {
    const onDismiss = vi.fn();
    const first = render(
      <MarketingPromptDialog
        open
        variant="signup"
        isAuthenticated={false}
        onDismiss={onDismiss}
        onCta={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = render(
      <MarketingPromptDialog
        open
        variant="signup"
        isAuthenticated={false}
        onDismiss={onDismiss}
        onCta={vi.fn()}
      />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(2);
    second.unmount();

    render(
      <MarketingPromptDialog
        open
        variant="signup"
        isAuthenticated={false}
        onDismiss={onDismiss}
        onCta={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    const overlay = [...document.querySelectorAll<HTMLElement>('[data-state="open"]')].find(
      (element) => element !== dialog,
    );
    expect(overlay).toBeDefined();
    // Radix starts listening for outside presses a tick after it mounts.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.pointerDown(overlay as HTMLElement);
    expect(onDismiss).toHaveBeenCalledTimes(3);
  });

  it("keeps its test id and variant on the layout", () => {
    render(
      <MarketingPromptDialog
        open
        variant="selling"
        isAuthenticated
        onDismiss={vi.fn()}
        onCta={vi.fn()}
      />,
    );
    expect(screen.getByTestId("marketing-prompt-dialog")).toHaveAttribute(
      "data-variant",
      "selling",
    );
  });

  it("closes on Escape and gives focus back to the control that opened it", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open prompt
          </button>
          <MarketingPromptDialog
            open={open}
            variant="signup"
            isAuthenticated={false}
            onDismiss={() => setOpen(false)}
            onCta={vi.fn()}
          />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open prompt" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
