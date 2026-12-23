import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog.js";
import { Drawer, DrawerDescription, DrawerTitle } from "./drawer.js";

const header = (
  <div data-testid="header">
    <DrawerTitle>Ada Lovelace</DrawerTitle>
    <DrawerDescription>ada@example.com</DrawerDescription>
  </div>
);

function Harness({
  showClose,
  opener,
}: {
  showClose?: boolean;
  /** Renders the control that opens the drawer outside of it, as a phone tab bar does. */
  opener?: (open: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      {opener?.(() => setOpen(true))}
      <Drawer
        open={open}
        onOpenChange={setOpen}
        side="left"
        trigger={<button type="button">Open menu</button>}
        header={header}
        footer={<button type="button">Sign out</button>}
        {...(showClose === undefined ? {} : { showClose })}
      >
        <a href="/home">Home</a>
      </Drawer>
    </>
  );
}

afterEach(() => vi.restoreAllMocks());

describe("Drawer", () => {
  it("is named by the header's title and described by its description", () => {
    render(
      <Drawer open onOpenChange={() => {}} side="left" header={header}>
        <p>Body</p>
      </Drawer>,
    );
    const drawer = screen.getByRole("dialog", { name: "Ada Lovelace" });
    expect(drawer).toHaveAccessibleDescription("ada@example.com");
    expect(drawer).toContainElement(screen.getByTestId("header"));
  });

  it("opts its scroll container out of Lenis smooth scroll on every side", () => {
    for (const side of ["left", "right", "bottom"] as const) {
      const { unmount } = render(
        <Drawer open onOpenChange={() => {}} side={side} header={header} />,
      );
      expect(screen.getByRole("dialog")).toHaveAttribute("data-lenis-prevent");
      unmount();
    }
  });

  it("is a full-height panel on the chosen edge, at the given width", () => {
    const { rerender } = render(
      <Drawer open onOpenChange={() => {}} side="left" header={header} />,
    );
    const drawer = screen.getByRole("dialog");
    expect(drawer).toHaveAttribute("data-side", "left");
    expect(drawer).toHaveAttribute("data-lax-motion", "sheet");
    expect(drawer.className).toContain("inset-y-0");
    expect(drawer.className).toContain("h-full");
    expect(drawer.className).toContain("left-0");
    expect(drawer.className).toContain("border-r");
    expect(drawer.className).toContain("w-[min(85vw,22rem)]");
    rerender(
      <Drawer open onOpenChange={() => {}} side="right" widthClassName="w-80" header={header} />,
    );
    expect(screen.getByRole("dialog").className).toContain("right-0");
    expect(screen.getByRole("dialog").className).toContain("w-80");
    expect(screen.getByRole("dialog").className).not.toContain("w-[min(85vw,22rem)]");
  });

  it("merges a product's surface classes over the kit's", () => {
    render(
      <Drawer
        open
        onOpenChange={() => {}}
        header={header}
        className="bg-surface shadow-lg"
        overlayClassName="bg-black/40"
      />,
    );
    const drawer = screen.getByRole("dialog");
    expect(drawer.className).toContain("bg-surface");
    expect(drawer.className).not.toContain("bg-lax-raised");
    expect(drawer.className).not.toContain("shadow-lax-lg");
    const scrim = document.querySelector('[data-lax-motion="scrim"]');
    expect(scrim?.className).toContain("bg-black/40");
    expect(scrim?.className).not.toContain("bg-lax-scrim");
  });

  it("does not make the body a focusable scroll region, and pins the footer to the bottom", () => {
    render(
      <Drawer
        open
        onOpenChange={() => {}}
        header={header}
        footer={<button type="button">Sign out</button>}
      >
        <a href="/home">Home</a>
      </Drawer>,
    );
    const drawer = screen.getByRole("dialog");
    expect(drawer.querySelector('[tabindex="0"]')).toBeNull();
    expect(screen.getByRole("link", { name: "Home" }).parentElement).toBe(drawer);
    expect(screen.getByRole("button", { name: "Sign out" }).parentElement?.className).toBe(
      "mt-auto",
    );
  });

  it("offers a Close button unless turned off", () => {
    const { rerender } = render(<Drawer open onOpenChange={() => {}} header={header} />);
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    rerender(<Drawer open onOpenChange={() => {}} header={header} showClose={false} />);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("wires the trigger to the drawer it opens", () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open menu" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    const drawer = screen.getByRole("dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", drawer.id);
  });

  it("closes from Escape, the scrim and the Close button", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open menu" });

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(trigger);
    const scrim = document.querySelector('[data-lax-motion="scrim"]') as HTMLElement;
    // Radix starts listening for an outside press a tick after the drawer opens.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.pointerDown(scrim);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps focus inside while open and returns it to the trigger", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open menu" });
    trigger.focus();
    fireEvent.click(trigger);
    const drawer = screen.getByRole("dialog");
    await waitFor(() => expect(drawer).toContainElement(document.activeElement as HTMLElement));
    fireEvent.keyDown(drawer, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("returns focus a frame late to an opener inside a region that is inert while open", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    render(
      <Harness
        opener={(open) => (
          <nav data-testid="tab-bar">
            <button type="button" onClick={open}>
              More
            </button>
          </nav>
        )}
      />,
    );
    const more = screen.getByRole("button", { name: "More" });
    more.focus();
    fireEvent.click(more);
    // The bar goes inert while the drawer is open, as the phone tab bar does.
    screen.getByTestId("tab-bar").setAttribute("inert", "");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(more).not.toHaveFocus();
    screen.getByTestId("tab-bar").removeAttribute("inert");
    act(() => {
      for (const frame of frames.splice(0)) frame(0);
    });
    expect(more).toHaveFocus();
  });

  it("leaves the Dialog's synchronous return of focus unchanged", async () => {
    function DialogHarness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog open={open} onOpenChange={setOpen} title="Rename sale">
            <p>Body</p>
          </Dialog>
        </>
      );
    }
    render(<DialogHarness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(opener).toHaveFocus();
  });
});
