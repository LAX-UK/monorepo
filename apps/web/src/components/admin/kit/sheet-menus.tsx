"use client";

import { Button } from "@auction/ui/lax/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@auction/ui/lax/menu";
import { ChevronDown, Eye, Mail, Monitor, Moon, Sun, UserMinus, Users } from "lucide-react";
import { useState } from "react";
import { SheetSection } from "./sheet-frame";

/**
 * A menu held open so its states can be read: an item under the pointer, a disabled one with its
 * reason, a shortcut, and the destructive item last after a separator.
 */
function OpenMenu() {
  return (
    <div className="h-[22rem]">
      <Menu open>
        <MenuTrigger asChild>
          <Button>
            Actions
            <ChevronDown aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent
          align="start"
          side="bottom"
          avoidCollisions={false}
          className="w-72"
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <MenuLabel>Northbank Gallery</MenuLabel>
          <MenuItem>
            <Eye aria-hidden />
            Open details
          </MenuItem>
          <MenuItem data-highlighted="">
            <Users aria-hidden />
            Change role
          </MenuItem>
          <MenuItem shortcut="mod+c">
            <Mail aria-hidden />
            Copy email
          </MenuItem>
          <MenuItem disabledReason="Only owners can make owners">
            <Users aria-hidden />
            Make owner
          </MenuItem>
          <MenuSeparator />
          <MenuItem tone="danger">
            <UserMinus aria-hidden />
            Remove from organisation
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}

/** A choose-one menu held open: the account menu's theme choice, with its dot on the chosen item. */
function OpenThemeMenu() {
  const [theme, setTheme] = useState("system");
  return (
    <div className="h-[14rem]">
      <Menu open>
        <MenuTrigger asChild>
          <Button>
            Account
            <ChevronDown aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent
          align="start"
          side="bottom"
          avoidCollisions={false}
          className="w-64"
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <MenuLabel>Theme</MenuLabel>
          <MenuRadioGroup aria-label="Theme" value={theme} onValueChange={setTheme}>
            <MenuRadioItem value="light">
              <Sun aria-hidden />
              Light
            </MenuRadioItem>
            <MenuRadioItem value="dark">
              <Moon aria-hidden />
              Dark
            </MenuRadioItem>
            <MenuRadioItem value="system">
              <Monitor aria-hidden />
              Match my device
            </MenuRadioItem>
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
    </div>
  );
}

export function SheetMenuChoices() {
  return (
    <SheetSection
      id="menu-choices"
      title="Menu choices"
      description="Choose one inside a menu: the chosen item shows a dot in the 32px start inset, at both densities, with or without an icon. Arrow keys move through the items, Enter or Space chooses and closes."
    >
      {() => <OpenThemeMenu />}
    </SheetSection>
  );
}

export function SheetMenus() {
  return (
    <SheetSection
      id="menus"
      title="Menus"
      description="A raised surface on the 8px menu radius with shadow md. Items sit on the 6px control radius, 32px for staff and 36px for clients; a disabled item says why under its label, and a destructive item comes last after a separator."
    >
      {() => <OpenMenu />}
    </SheetSection>
  );
}
