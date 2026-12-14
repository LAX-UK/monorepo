"use client";

import { Button } from "@auction/ui/lax/button";
import { ConfirmDialog } from "@auction/ui/lax/confirm-dialog";
import { Dialog, DialogClose } from "@auction/ui/lax/dialog";
import { Drawer, DrawerDescription, DrawerTitle } from "@auction/ui/lax/drawer";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@auction/ui/lax/menu";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { KitSection, KitState, openToSee } from "./kit-frame.js";

function DialogDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Change delivery address"
        description="Applies to orders that have not shipped."
        footer={
          <>
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button variant="primary">Save address</Button>
          </>
        }
      >
        <p className="text-sm">The address form goes here.</p>
      </Dialog>
    </>
  );
}

function ConfirmDemo({ loading }: { loading: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        {loading ? "Open, working" : "Open confirmation"}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Remove this saved item?"
        body="It leaves your list. You can save it again later."
        confirmLabel="Remove"
        loading={loading}
        loadingLabel="Removing…"
        onConfirm={() => setOpen(false)}
      />
    </>
  );
}

function DrawerDemo() {
  const [open, setOpen] = useState(false);
  return (
    <Drawer
      open={open}
      onOpenChange={setOpen}
      trigger={<Button>Open drawer</Button>}
      header={
        <div>
          <DrawerTitle>Your basket</DrawerTitle>
          <DrawerDescription>Two prints</DrawerDescription>
        </div>
      }
      footer={<Button variant="primary">Go to checkout</Button>}
    >
      <p className="text-sm">The basket lines go here.</p>
    </Drawer>
  );
}

export function SheetOverlays() {
  return (
    <KitSection
      id="client-kit-overlays"
      title="Dialog, Drawer and Menu"
      description="Layers that open from a control. They are drawn closed here, because an open one covers the sheet: open each to see it, its focus and its close."
    >
      <KitState label={openToSee("Dialog")}>
        <DialogDemo />
      </KitState>
      <KitState label={openToSee("Confirm dialog")}>
        <ConfirmDemo loading={false} />
      </KitState>
      <KitState label={openToSee("Confirm dialog, loading")}>
        <ConfirmDemo loading />
      </KitState>
      <KitState label={openToSee("Drawer")}>
        <DrawerDemo />
      </KitState>
      <KitState label={openToSee("Menu")}>
        <Menu>
          <MenuTrigger asChild>
            <Button>
              Actions
              <ChevronDown aria-hidden />
            </Button>
          </MenuTrigger>
          <MenuContent align="start" className="w-64">
            <MenuItem>View order</MenuItem>
            <MenuItem disabledReason="Returns open after delivery">Start a return</MenuItem>
            <MenuSeparator />
            <MenuItem tone="danger">Cancel order</MenuItem>
          </MenuContent>
        </Menu>
      </KitState>
    </KitSection>
  );
}
