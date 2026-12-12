"use client";

import { Button } from "@auction/ui/lax/button";
import { DialogClose } from "@auction/ui/lax/dialog";
import { DenseDialog, type DenseDialogSize } from "@auction/ui/lax/dialog-dense";
import { DrawerPanel, type DrawerPanelSize } from "@auction/ui/lax/drawer-panel";
import { Field } from "@auction/ui/lax/field";
import { TextArea } from "@auction/ui/lax/input";
import { useState } from "react";
import { SheetSection } from "./sheet-frame";

type DenseSize = DenseDialogSize;

const DIALOGS: {
  size: DenseSize;
  label: string;
  title: string;
  description: string;
  confirm: string;
}[] = [
  {
    size: "sm",
    label: "Dialog 440",
    title: "Refund £20.00 to Ada Lovelace?",
    description: "The refund goes back to the card used. It cannot be undone.",
    confirm: "Refund £20.00",
  },
  {
    size: "md",
    label: "Dialog 560",
    title: "Change the buyer's premium",
    description: "Applies to lots that have not sold. Sold lots keep the rate they closed at.",
    confirm: "Save premium",
  },
  {
    size: "lg",
    label: "Dialog 960",
    title: "Condition report",
    description: "Photographs and notes from the specialist.",
    confirm: "Approve report",
  },
];

const PANELS: { size: DrawerPanelSize; label: string }[] = [
  { size: "md", label: "Side panel 480" },
  { size: "lg", label: "Side panel 640" },
];

function DenseDialogs() {
  const [open, setOpen] = useState<DenseSize | null>(null);
  return (
    <>
      {DIALOGS.map((dialog) => (
        <DenseDialog
          key={dialog.size}
          open={open === dialog.size}
          onOpenChange={(next) => setOpen(next ? dialog.size : null)}
          size={dialog.size}
          title={dialog.title}
          description={dialog.description}
          footer={
            <>
              <DialogClose asChild>
                <Button>Cancel</Button>
              </DialogClose>
              <Button variant="primary">{dialog.confirm}</Button>
            </>
          }
        >
          <Field label="Reason" description="Kept in the audit log.">
            <TextArea placeholder="What changed and why" />
          </Field>
        </DenseDialog>
      ))}
      {DIALOGS.map((dialog) => (
        <Button key={dialog.size} onClick={() => setOpen(dialog.size)}>
          {dialog.label}
        </Button>
      ))}
    </>
  );
}

function SidePanels() {
  const [open, setOpen] = useState<DrawerPanelSize | null>(null);
  return (
    <>
      {PANELS.map((panel) => (
        <DrawerPanel
          key={panel.size}
          open={open === panel.size}
          onOpenChange={(next) => setOpen(next ? panel.size : null)}
          size={panel.size}
          title="Invoice 1042"
          description="Ada Lovelace, £4,140.00"
          footer={
            <>
              <DialogClose asChild>
                <Button>Cancel</Button>
              </DialogClose>
              <Button variant="primary">Save</Button>
            </>
          }
        >
          <Field label="Note" optional>
            <TextArea placeholder="Anything the team should know" />
          </Field>
        </DrawerPanel>
      ))}
      {PANELS.map((panel) => (
        <Button key={panel.size} onClick={() => setOpen(panel.size)}>
          {panel.label}
        </Button>
      ))}
    </>
  );
}

export function SheetPanels() {
  return (
    <SheetSection
      id="dense-overlays"
      title="Dense dialogs and side panel"
      description="The staff tools' dialog at 440, 560 and 960px: centred at every width, 20px padding, a 16px title and the actions on a sunken footer. The side panel is 480px (640px wide) from a phone's full width, with a hairline header, a scrolling body and a pinned footer."
    >
      {() => (
        <div className="flex flex-wrap gap-2">
          <DenseDialogs />
          <SidePanels />
        </div>
      )}
    </SheetSection>
  );
}
