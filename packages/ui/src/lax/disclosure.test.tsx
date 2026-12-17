import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Disclosure, DisclosureGroup, DisclosureItem } from "./index.js";

describe("Disclosure", () => {
  it("is closed by default and opens with its trigger", () => {
    render(<Disclosure title="Terms">Body</Disclosure>);
    const trigger = screen.getByRole("button", { name: "Terms" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Body")).not.toBeVisible();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Body")).toBeInTheDocument();
  });

  it("carries the slots the disclosure motion keys on, trigger directly under the root", () => {
    const { container } = render(
      <Disclosure title="Terms" defaultOpen>
        <p>Body</p>
      </Disclosure>,
    );
    const root = container.querySelector('[data-slot="collapsible"]');
    expect(root?.querySelector(':scope > [data-slot="collapsible-trigger"]')).not.toBeNull();
    const content = root?.querySelector(':scope > [data-slot="collapsible-content"]');
    expect(content).toHaveAttribute("data-state", "open");
    // The fade runs on the content's children: the content holds one wrapper.
    expect(content?.children).toHaveLength(1);
  });

  it("can be controlled and reports changes", () => {
    const onOpenChange = vi.fn();
    render(
      <Disclosure title="Terms" open={false} onOpenChange={onOpenChange}>
        Body
      </Disclosure>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Terms" }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.getByText("Body")).not.toBeVisible();
  });

  it("has no axe violations open or closed", async () => {
    const { container } = render(
      <>
        <Disclosure title="One">A</Disclosure>
        <Disclosure title="Two" defaultOpen framed>
          B
        </Disclosure>
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("DisclosureGroup", () => {
  const group = (props = {}) => (
    <DisclosureGroup {...props}>
      <DisclosureItem value="a" title="First">
        A
      </DisclosureItem>
      <DisclosureItem value="b" title="Second" headingAs="h4">
        B
      </DisclosureItem>
    </DisclosureGroup>
  );

  it("opens one item at a time and lets it close again", async () => {
    render(group());
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    await waitFor(() => expect(screen.getByText("B")).toBeVisible());
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    await waitFor(() => expect(screen.getByText("B")).not.toBeVisible());
    expect(screen.getByText("A")).not.toBeVisible();
  });

  it("opens several at once when multiple", () => {
    render(group({ type: "multiple" }));
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("wraps each trigger in a heading of the chosen level", () => {
    render(group());
    expect(screen.getByRole("heading", { level: 3, name: "First" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Second" })).toBeInTheDocument();
  });

  it("carries the accordion slots the motion keys on", () => {
    const { container } = render(group({ defaultValue: "a" }));
    const item = container.querySelector('[data-slot="accordion-item"]');
    expect(item?.querySelector(':scope > * > [data-slot="accordion-trigger"]')).not.toBeNull();
    expect(item?.querySelector(':scope > [data-slot="accordion-content"]')).not.toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(group({ defaultValue: "a" }));
    expect(await axeViolations(container)).toEqual([]);
  });
});
