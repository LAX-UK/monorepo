import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { DrawerPanel } from "./drawer-panel.js";

describe("DrawerPanel", () => {
  it("is a dialog on the right edge, 480px from 640px up and full width below", () => {
    render(
      <DrawerPanel open onOpenChange={() => {}} title="Invoice 1042">
        <p>Body</p>
      </DrawerPanel>,
    );
    const panel = screen.getByRole("dialog", { name: "Invoice 1042" });
    expect(panel).toHaveAttribute("data-side", "right");
    expect(panel.className).toContain("w-full");
    expect(panel.className).toContain("sm:w-[480px]");
    expect(panel.className).toContain("right-0");
    expect(panel.className).toContain("p-0");
    expect(panel.className).toContain("gap-0");
  });

  it("is 640px for the large size", () => {
    render(
      <DrawerPanel open onOpenChange={() => {}} title="Edit sale" size="lg">
        <p>Body</p>
      </DrawerPanel>,
    );
    const panel = screen.getByRole("dialog");
    expect(panel.className).toContain("sm:w-[640px]");
    expect(panel.className).not.toContain("sm:w-[480px]");
  });

  it("has a hairline header with the title, status, description, actions and one Close", () => {
    render(
      <DrawerPanel
        open
        onOpenChange={() => {}}
        title="Invoice 1042"
        description="Ada Lovelace, £4,140.00"
        status={<span>Paid</span>}
        actions={<button type="button">Open full page</button>}
      >
        <p>Body</p>
      </DrawerPanel>,
    );
    const panel = screen.getByRole("dialog", { name: "Invoice 1042" });
    expect(panel).toHaveAccessibleDescription("Ada Lovelace, £4,140.00");
    const header = screen.getByText("Invoice 1042").closest("header");
    expect(header?.className).toContain("border-b");
    expect(header?.className).toContain("px-5 py-4");
    expect(header).toContainElement(screen.getByText("Paid"));
    expect(header).toContainElement(screen.getByRole("button", { name: "Open full page" }));
    expect(header).toContainElement(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.getAllByRole("button", { name: /close/i })).toHaveLength(1);
  });

  it("scrolls the body between header and footer, and the body takes focus from the keyboard", () => {
    render(
      <DrawerPanel
        open
        onOpenChange={() => {}}
        title="Invoice 1042"
        footer={<button type="button">Save</button>}
      >
        <p>Body</p>
      </DrawerPanel>,
    );
    const body = screen.getByRole("region", { name: "Panel content" });
    expect(body).toHaveAttribute("tabindex", "0");
    expect(body.className).toContain("overflow-y-auto");
    expect(body.className).toContain("px-5 py-5");
    const footer = screen.getByRole("button", { name: "Save" }).parentElement;
    expect(footer?.className).toContain("border-t");
    expect(footer?.className).toContain("px-5");
  });

  it("starts focus on the title, not on a header button", async () => {
    render(
      <DrawerPanel open onOpenChange={() => {}} title="Invoice 1042">
        <p>Body</p>
      </DrawerPanel>,
    );
    await waitFor(() => expect(screen.getByText("Invoice 1042")).toHaveFocus());
  });

  it("closes from Close and from Escape, and returns focus to the opener", async () => {
    function Harness({ onChange }: { onChange: (open: boolean) => void }) {
      const [open, setOpen] = React.useState(false);
      return (
        <DrawerPanel
          open={open}
          onOpenChange={(next) => {
            onChange(next);
            setOpen(next);
          }}
          trigger={<button type="button">Open</button>}
          title="Invoice 1042"
        >
          <p>Body</p>
        </DrawerPanel>
      );
    }
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
    fireEvent.click(opener);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("DrawerPanel docked beside a list", () => {
  it("draws no scrim when not modal, lets the host hook the panel, and keeps Escape", () => {
    const onOpenChange = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <DrawerPanel
        open
        modal={false}
        onOpenChange={onOpenChange}
        title="Order 1042"
        detail={<p>3 of 12</p>}
        actions={<button type="button">Open full page</button>}
        actionsFirst
        actionsProps={{ "data-hook-actions": "" }}
        footer={<button type="button">Save</button>}
        footerProps={{ "data-hook-footer": "" }}
        contentProps={{ "data-hook-panel": "", onKeyDown }}
      >
        <p>Body</p>
      </DrawerPanel>,
    );
    const panel = screen.getByRole("dialog", { name: "Order 1042" });
    expect(panel).toHaveAttribute("data-hook-panel");
    expect(document.querySelector("[data-lax-motion=scrim]")).toBeNull();
    expect(screen.getByText("3 of 12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open full page" }).parentElement).toHaveClass(
      "order-first",
    );
    expect(
      screen.getByRole("button", { name: "Save" }).closest("[data-hook-footer]"),
    ).not.toBeNull();
    fireEvent.keyDown(panel, { key: "j" });
    expect(onKeyDown).toHaveBeenCalled();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("DrawerPanel docked (non-modal) focus", () => {
  function Docked({
    contentProps,
  }: { contentProps?: React.ComponentProps<typeof DrawerPanel>["contentProps"] }) {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <DrawerPanel
          open={open}
          onOpenChange={setOpen}
          modal={false}
          title="Order 1042"
          {...(contentProps ? { contentProps } : {})}
        >
          <p>Body</p>
        </DrawerPanel>
      </>
    );
  }

  it("focuses the title on open, and Escape closes and returns focus to the opener", async () => {
    render(<Docked />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    const panel = await screen.findByRole("dialog", { name: "Order 1042" });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Order 1042" })).toHaveFocus());
    fireEvent.keyDown(panel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("runs a host onCloseAutoFocus and still returns focus, unless the host prevents it", async () => {
    const host = vi.fn();
    const { unmount } = render(<Docked contentProps={{ onCloseAutoFocus: host }} />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(host).toHaveBeenCalled());
    await waitFor(() => expect(opener).toHaveFocus());
    unmount();

    const prevent = vi.fn((event: Event) => event.preventDefault());
    render(<Docked contentProps={{ onCloseAutoFocus: prevent }} />);
    const second = screen.getByRole("button", { name: "Open" });
    second.focus();
    fireEvent.click(second);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(prevent).toHaveBeenCalled());
    expect(second).not.toHaveFocus();
  });
});
