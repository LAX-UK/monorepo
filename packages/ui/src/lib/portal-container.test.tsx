import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog.js";
import {
  Popover as UiPopover,
  PopoverContent as UiPopoverContent,
} from "../components/ui/popover.js";
import { Sheet, SheetContent, SheetTitle } from "../components/ui/sheet.js";
import { DenseDialog } from "../lax/dialog-dense.js";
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

  it("portals into the dialog content inside a Dialog", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>t</DialogTitle>
          {popover}
        </DialogContent>
      </Dialog>,
    );
    expect(document.querySelector("[data-lax-motion=dialog]")).toContainElement(
      screen.getByText("ui list"),
    );
  });

  it("portals into the lax dialog content inside a DenseDialog", () => {
    render(
      <DenseDialog open onOpenChange={() => {}} title="t">
        {laxPopover}
      </DenseDialog>,
    );
    expect(document.querySelector("[data-lax-motion=dialog]")).toContainElement(
      screen.getByText("lax list"),
    );
  });
});
