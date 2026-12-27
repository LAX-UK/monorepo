import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { LaxDensityProvider } from "./density.js";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuNote,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "./menu.js";

function Basic({
  onRename = () => {},
  onDelete = () => {},
  contentClassName,
}: {
  onRename?: () => void;
  onDelete?: () => void;
  contentClassName?: string;
}) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button">Actions</button>
      </MenuTrigger>
      <MenuContent {...(contentClassName ? { className: contentClassName } : {})}>
        <MenuLabel>Lot</MenuLabel>
        <MenuItem onSelect={onRename}>Rename</MenuItem>
        <MenuItem disabled>Duplicate</MenuItem>
        <MenuSeparator />
        <MenuItem tone="danger" onSelect={onDelete}>
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

const trigger = () => screen.getByRole("button", { name: "Actions" });

async function openByKey(key = "Enter") {
  trigger().focus();
  fireEvent.keyDown(trigger(), { key });
  return screen.findByRole("menu");
}

describe("Menu", () => {
  it("is closed to start, with a trigger that says it opens a menu", () => {
    render(<Basic />);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger()).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it.each(["Enter", " ", "ArrowDown"])(
    "opens with the %j key and moves focus into the menu",
    async (key) => {
      render(<Basic />);
      const menu = await openByKey(key);
      expect(trigger()).toHaveAttribute("aria-expanded", "true");
      await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    },
  );

  it("lists items by role, with the disabled one marked", async () => {
    render(<Basic />);
    await openByKey();
    expect(screen.getAllByRole("menuitem").map((n) => n.textContent)).toEqual([
      "Rename",
      "Duplicate",
      "Delete",
    ]);
    expect(screen.getByRole("menuitem", { name: "Duplicate" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("starts on the first item, moves with the arrow keys skipping disabled ones, and stops at the ends", async () => {
    render(<Basic />);
    await openByKey();
    const item = (name: string) => screen.getByRole("menuitem", { name });
    await waitFor(() => expect(item("Rename")).toHaveFocus());
    fireEvent.keyDown(item("Rename"), { key: "ArrowDown" });
    await waitFor(() => expect(item("Delete")).toHaveFocus());
    fireEvent.keyDown(item("Delete"), { key: "ArrowDown" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(item("Delete")).toHaveFocus();
    fireEvent.keyDown(item("Delete"), { key: "ArrowUp" });
    await waitFor(() => expect(item("Rename")).toHaveFocus());
  });

  it("jumps to the last and first items with End and Home", async () => {
    render(<Basic />);
    await openByKey();
    const item = (name: string) => screen.getByRole("menuitem", { name });
    await waitFor(() => expect(item("Rename")).toHaveFocus());
    fireEvent.keyDown(item("Rename"), { key: "End" });
    await waitFor(() => expect(item("Delete")).toHaveFocus());
    fireEvent.keyDown(item("Delete"), { key: "Home" });
    await waitFor(() => expect(item("Rename")).toHaveFocus());
  });

  it("selects with Enter, closes, and returns focus to the trigger", async () => {
    const onRename = vi.fn();
    render(<Basic onRename={onRename} />);
    const menu = await openByKey();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Rename" }), { key: "Enter" });
    expect(onRename).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    render(<Basic />);
    const menu = await openByKey();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement ?? menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
  });

  it("does not run a disabled item", async () => {
    const onSelect = vi.fn();
    render(
      <Menu>
        <MenuTrigger asChild>
          <button type="button">Actions</button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem disabled onSelect={onSelect}>
            Duplicate
          </MenuItem>
        </MenuContent>
      </Menu>,
    );
    await openByKey();
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("leaves the rest of the page available to assistive technology while open (non-modal)", async () => {
    render(
      <>
        <a href="#main">Skip to content</a>
        <Basic />
      </>,
    );
    await openByKey();
    expect(screen.getByRole("link", { name: "Skip to content" })).toBeInTheDocument();
    expect(document.body).not.toHaveStyle({ pointerEvents: "none" });
  });

  it("can be made modal", async () => {
    render(
      <>
        <a href="#main">Skip to content</a>
        <Menu modal>
          <MenuTrigger asChild>
            <button type="button">Actions</button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem>Rename</MenuItem>
          </MenuContent>
        </Menu>
      </>,
    );
    await openByKey();
    expect(screen.queryByRole("link", { name: "Skip to content" })).toBeNull();
  });

  it("works controlled", async () => {
    const onOpenChange = vi.fn();
    render(
      <Menu open onOpenChange={onOpenChange}>
        <MenuTrigger asChild>
          <button type="button">Actions</button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem>Rename</MenuItem>
        </MenuContent>
      </Menu>,
    );
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("merges a className on the content after its own and aligns to the end", async () => {
    render(<Basic contentClassName="min-w-64 mt-1" />);
    const menu = await openByKey();
    expect(menu).toHaveClass("min-w-64", "mt-1", "rounded-lax-menu");
    expect(menu).not.toHaveClass("min-w-48");
    expect(menu).toHaveAttribute("data-align", "end");
  });

  it("takes the layer attributes and the density of where it was opened", async () => {
    render(
      <LaxDensityProvider density="client">
        <Basic />
      </LaxDensityProvider>,
    );
    const menu = await openByKey();
    expect(menu).toHaveAttribute("data-lax-ui");
    expect(menu).toHaveAttribute("data-lax-density", "client");
  });

  it("has no accessibility violations when open", async () => {
    const { baseElement } = render(<Basic />);
    await openByKey();
    expect(await axeViolations(baseElement)).toEqual([]);
  });
});

describe("MenuItem", () => {
  function open(items: React.ReactNode) {
    render(
      <Menu>
        <MenuTrigger asChild>
          <button type="button">Actions</button>
        </MenuTrigger>
        <MenuContent>{items}</MenuContent>
      </Menu>,
    );
    return openByKey();
  }

  it("shows a shortcut as key caps after the label", async () => {
    await open(<MenuItem shortcut="e">Edit</MenuItem>);
    const item = screen.getByRole("menuitem");
    expect(item.querySelector("kbd")).toHaveTextContent("E");
  });

  it("with a disabledReason disables the item and shows the reason under it", async () => {
    const onSelect = vi.fn();
    await open(
      <MenuItem disabledReason="Sold lots can't be deleted" onSelect={onSelect}>
        Delete
      </MenuItem>,
    );
    const item = screen.getByRole("menuitem");
    expect(item).toHaveAttribute("aria-disabled", "true");
    expect(item).toHaveTextContent("Sold lots can't be deleted");
    fireEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("paints the danger tone red and keeps the default tone plain", async () => {
    await open(
      <>
        <MenuItem>Rename</MenuItem>
        <MenuItem tone="danger">Delete</MenuItem>
      </>,
    );
    expect(screen.getByRole("menuitem", { name: "Delete" }).className).toContain("text-lax-danger");
    expect(screen.getByRole("menuitem", { name: "Rename" }).className).not.toContain(
      "text-lax-danger",
    );
  });

  it("merges a className after its own", async () => {
    await open(<MenuItem className="font-bold min-h-12">Rename</MenuItem>);
    const item = screen.getByRole("menuitem");
    expect(item).toHaveClass("font-bold", "min-h-12", "rounded-lax-control");
    expect(item).not.toHaveClass("min-h-lax-control-sm");
  });

  it("renders as the child element with asChild, e.g. a link", async () => {
    const onSelect = vi.fn();
    await open(
      <MenuItem asChild shortcut="g" onSelect={onSelect}>
        <a href="/lots">Open lots</a>
      </MenuItem>,
    );
    const item = screen.getByRole("menuitem", { name: "Open lots" });
    expect(item.tagName).toBe("A");
    expect(item).toHaveAttribute("href", "/lots");
    expect(item.querySelector("kbd")).toBeNull();
  });
});

describe("MenuCheckboxItem and MenuRadioItem", () => {
  it("toggles a checkbox item, reporting the state through role and aria-checked", async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return (
        <Menu>
          <MenuTrigger asChild>
            <button type="button">View</button>
          </MenuTrigger>
          <MenuContent>
            <MenuCheckboxItem checked={on} onCheckedChange={setOn}>
              Show sold
            </MenuCheckboxItem>
          </MenuContent>
        </Menu>
      );
    }
    render(<Harness />);
    screen.getByRole("button", { name: "View" }).focus();
    fireEvent.keyDown(screen.getByRole("button", { name: "View" }), { key: "Enter" });
    const item = await screen.findByRole("menuitemcheckbox", { name: "Show sold" });
    expect(item).toHaveAttribute("aria-checked", "false");
    fireEvent.click(item);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.keyDown(screen.getByRole("button", { name: "View" }), { key: "Enter" });
    expect(await screen.findByRole("menuitemcheckbox", { name: "Show sold" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("chooses one radio item of a group", async () => {
    function Harness() {
      const [value, setValue] = useState("comfortable");
      return (
        <>
          <Menu>
            <MenuTrigger asChild>
              <button type="button">Density</button>
            </MenuTrigger>
            <MenuContent>
              <MenuRadioGroup value={value} onValueChange={setValue}>
                <MenuRadioItem value="comfortable">Comfortable</MenuRadioItem>
                <MenuRadioItem value="compact">Compact</MenuRadioItem>
              </MenuRadioGroup>
            </MenuContent>
          </Menu>
          <output data-testid="value">{value}</output>
        </>
      );
    }
    render(<Harness />);
    screen.getByRole("button", { name: "Density" }).focus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Density" }), { key: "Enter" });
    expect(await screen.findByRole("menuitemradio", { name: "Comfortable" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Compact" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Compact" }));
    expect(screen.getByTestId("value").textContent).toBe("compact");
  });

  it("keeps a 32px start inset on indicator items and merges className", async () => {
    render(
      <Menu open>
        <MenuTrigger asChild>
          <button type="button">View</button>
        </MenuTrigger>
        <MenuContent>
          <MenuCheckboxItem checked className="font-bold">
            Show sold
          </MenuCheckboxItem>
          <MenuRadioGroup value="a">
            <MenuRadioItem value="a" className="underline">
              A
            </MenuRadioItem>
          </MenuRadioGroup>
        </MenuContent>
      </Menu>,
    );
    expect(screen.getByRole("menuitemcheckbox")).toHaveClass("pl-8!", "font-bold");
    expect(screen.getByRole("menuitemradio")).toHaveClass("pl-8!", "underline");
  });
});

describe("MenuLabel, MenuNote and MenuSeparator", () => {
  it("renders a label, a note that is not an item, and a separator with merged classes", () => {
    render(
      <Menu open>
        <MenuTrigger asChild>
          <button type="button">Actions</button>
        </MenuTrigger>
        <MenuContent>
          <MenuLabel className="uppercase">Lot</MenuLabel>
          <MenuNote id="why" className="italic">
            Sold lots are locked
          </MenuNote>
          <MenuItem disabled aria-describedby="why">
            Delete
          </MenuItem>
          <MenuSeparator className="my-2" />
        </MenuContent>
      </Menu>,
    );
    expect(screen.getByText("Lot")).toHaveClass("uppercase", "text-lax-muted");
    expect(screen.getByText("Sold lots are locked")).toHaveClass("italic", "text-lax-muted");
    expect(screen.queryByRole("menuitem", { name: /Sold lots/ })).toBeNull();
    expect(screen.getByRole("menuitem")).toHaveAccessibleDescription("Sold lots are locked");
    expect(screen.getByRole("separator")).toHaveClass("my-2");
    expect(screen.getByRole("separator")).not.toHaveClass("my-1");
  });
});
