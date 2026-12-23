import { render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetTitle,
} from "../components/ui/bottom-sheet.js";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog.js";
import {
  Popover as UiPopover,
  PopoverContent as UiPopoverContent,
} from "../components/ui/popover.js";
import { Sheet, SheetContent, SheetTitle } from "../components/ui/sheet.js";
import { DenseDialog } from "../lax/dialog-dense.js";
import { Dialog as LaxDialog } from "../lax/dialog.js";
import { DrawerPanel } from "../lax/drawer-panel.js";
import { Drawer } from "../lax/drawer.js";
import { FullScreenDialog } from "../lax/full-screen-dialog.js";
import { Popover, PopoverContent } from "../lax/popover.js";

const popover = (
  <UiPopover open>
    <UiPopoverContent>ui list</UiPopoverContent>
  </UiPopover>
);
const laxPopover = (
  <Popover open>
    <PopoverContent>lax list</PopoverContent>
  </Popover>
);

describe("popover portal container", () => {
  it("portals into document.body outside a modal", () => {
    render(
      <>
        {popover}
        {laxPopover}
      </>,
    );
    for (const text of ["ui list", "lax list"]) {
      expect(
        screen.getByText(text).closest("[data-slot=popover-content]")?.parentElement?.parentElement,
      ).toBe(document.body);
    }
  });

  it("portals into the sheet content inside a Sheet", () => {
    render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>t</SheetTitle>
          {popover}
          {laxPopover}
        </SheetContent>
      </Sheet>,
    );
    const sheet = document.querySelector("[data-lax-motion=sheet]");
    expect(sheet).not.toBeNull();
    expect(sheet).toContainElement(screen.getByText("ui list"));
    expect(sheet).toContainElement(screen.getByText("lax list"));
  });

  const expectOnBody = (text: string) => {
    const content = screen.getByText(text).closest("[data-slot=popover-content]");
    expect(content?.parentElement?.parentElement).toBe(document.body);
  };

  // Transformed modal content would become the containing block of the fixed popper and clip it,
  // so these keep portalling to the body and open the popover modally.
  it("keeps popovers on the body inside a transformed Dialog", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>t</DialogTitle>
          {popover}
          {laxPopover}
        </DialogContent>
      </Dialog>,
    );
    expectOnBody("ui list");
    expectOnBody("lax list");
  });

  it("keeps popovers on the body inside DenseDialog and the lax Dialog", () => {
    render(
      <>
        <DenseDialog open onOpenChange={() => {}} title="t">
          {laxPopover}
        </DenseDialog>
        <LaxDialog open onOpenChange={() => {}} title="t">
          {popover}
        </LaxDialog>
      </>,
    );
    expectOnBody("lax list");
    expectOnBody("ui list");
  });

  it("keeps popovers on the body inside a vaul BottomSheet", () => {
    render(
      <BottomSheet open>
        <BottomSheetContent>
          <BottomSheetTitle>t</BottomSheetTitle>
          {popover}
        </BottomSheetContent>
      </BottomSheet>,
    );
    expectOnBody("ui list");
  });

  // A popover in a centred dialog opens as a Radix modal popover: the dialog is hidden and inert
  // (aria-hidden, and inert for the ui popover) while it is open, so it sits on the body, outside every other piece of content.
  const expectModalOutside = async (text: string, surface: string, inert = true) => {
    const content = screen.getByText(text).closest("[data-slot=popover-content]");
    expect(content?.parentElement?.parentElement).toBe(document.body);
    const dialog = document.querySelector(surface);
    expect(dialog, `${surface} is rendered`).not.toBeNull();
    expect(dialog?.contains(content ?? null)).toBe(false);
    await waitFor(() => {
      expect(dialog?.closest("[aria-hidden=true]") ?? dialog).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      if (inert) expect(dialog?.closest("[inert]")).not.toBeNull();
    });
  };

  it("opens a popover in the ui Dialog as a modal popover", async () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>t</DialogTitle>
          {popover}
        </DialogContent>
      </Dialog>,
    );
    await expectModalOutside("ui list", "[role=dialog]");
  });

  it("opens a popover in the lax Dialog as a modal popover", async () => {
    render(
      <LaxDialog open onOpenChange={() => {}} title="t">
        {laxPopover}
      </LaxDialog>,
    );
    await expectModalOutside("lax list", "[role=dialog]", false);
  });

  it("opens a popover in a BottomSheet as a modal popover", async () => {
    render(
      <BottomSheet open>
        <BottomSheetContent>
          <BottomSheetTitle>t</BottomSheetTitle>
          {popover}
        </BottomSheetContent>
      </BottomSheet>,
    );
    await expectModalOutside("ui list", "[role=dialog]");
  });

  it("portals into the FullScreenDialog content", () => {
    render(
      <FullScreenDialog open onOpenChange={() => {}} title="t">
        {popover}
        {laxPopover}
      </FullScreenDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "t" });
    expect(dialog).toContainElement(screen.getByText("ui list"));
    expect(dialog).toContainElement(screen.getByText("lax list"));
  });

  it("holds the popover until the sheet has mounted, then mounts its child once", () => {
    let mounts = 0;
    function Counted() {
      useEffect(() => {
        mounts += 1;
      }, []);
      return <span>counted</span>;
    }
    render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>t</SheetTitle>
          <UiPopover open>
            <UiPopoverContent>
              <Counted />
            </UiPopoverContent>
          </UiPopover>
        </SheetContent>
      </Sheet>,
    );
    expect(document.querySelector("[data-lax-motion=sheet]")).toContainElement(
      screen.getByText("counted"),
    );
    expect(mounts).toBe(1);
  });

  it("opens a popover outside any modal non-modally", () => {
    render(
      <UiPopover open>
        <UiPopoverContent>outside</UiPopoverContent>
      </UiPopover>,
    );
    expect(document.body.style.pointerEvents).not.toBe("none");
  });

  it("portals into the untransformed lax Drawer and DrawerPanel", () => {
    render(
      <>
        <Drawer open onOpenChange={() => {}} header={<span>h</span>}>
          {laxPopover}
        </Drawer>
        <DrawerPanel open onOpenChange={() => {}} title="p">
          {popover}
        </DrawerPanel>
      </>,
    );
    for (const text of ["lax list", "ui list"]) {
      expect(screen.getByText(text).closest("[data-lax-motion=sheet]")).not.toBeNull();
    }
  });
});
