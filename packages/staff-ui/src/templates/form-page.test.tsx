import { Field, TextInput } from "@auction/ui/lax";
import { render, screen } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it } from "vitest";
import { StaffAccessProvider } from "../access/staff-access.js";
import { FormActions } from "../forms/form-section.js";
import { StaffButton } from "../primitives/button.js";
import { FormPage, FormPageSkeleton } from "./form-page.js";

describe("FormPage", () => {
  it("shows a status badge beside the title", () => {
    render(
      <FormPage title="Collections" status={<span>Charging off</span>}>
        <form aria-label="Storage" />
      </FormPage>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Collections" });
    expect(heading.parentElement?.textContent).toContain("Charging off");
  });

  it("orders the title, tabs, notice and form", () => {
    render(
      <FormPage
        breadcrumbs={<nav aria-label="Breadcrumb">Lots</nav>}
        title="Edit lot"
        description="Catalogue copy only while the lot is live."
        tabs={<nav aria-label="Edit sections">Sections</nav>}
        notice={<output>Synced from ATG</output>}
      >
        <form aria-label="Lot" />
      </FormPage>,
    );
    const order = [
      screen.getByRole("navigation", { name: "Breadcrumb" }),
      screen.getByRole("heading", { level: 1, name: "Edit lot" }),
      screen.getByRole("navigation", { name: "Edit sections" }),
      screen.getByRole("status"),
      screen.getByRole("form", { name: "Lot" }),
    ];
    for (let index = 1; index < order.length; index += 1) {
      const previous = order[index - 1] as HTMLElement;
      const next = order[index] as HTMLElement;
      expect(
        previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(screen.getByText("Catalogue copy only while the lot is live.")).toBeInTheDocument();
  });

  it("keeps the title while the form loads", () => {
    const { container } = render(<FormPageSkeleton title="New lot" sections={2} />);
    expect(screen.getByRole("heading", { level: 1, name: "New lot" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
  });
});

describe("FormPage access", () => {
  async function axeViolations(container: HTMLElement) {
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // jsdom does not lay out or paint, so contrast is checked in the browser captures.
      rules: { "color-contrast": { enabled: false } },
    });
    return results.violations.map((v) => `${v.id}: ${v.help}`);
  }

  function editor(over: Partial<React.ComponentProps<typeof FormPage>> = {}) {
    return (
      <FormPage
        title="Edit artwork"
        primaryAction={<StaffButton>Preview</StaffButton>}
        status={<span>Live</span>}
        {...over}
      >
        <Field label="Title">
          <TextInput defaultValue="Harbour at dusk" />
        </Field>
        <FormActions>
          <StaffButton edits>Save changes</StaffButton>
        </FormActions>
      </FormPage>
    );
  }

  it("is a normal, editable form by default", () => {
    render(editor());
    expect(screen.getByLabelText("Title")).not.toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
    expect(screen.queryByText("View only")).not.toBeInTheDocument();
  });

  it("read-only shows values as read-only text, says View only and drops the edit buttons", () => {
    render(editor({ access: "read-only", roleLabel: "Finance" }));
    const title = screen.getByLabelText("Title");
    expect(title).toHaveAttribute("readonly");
    expect(title).not.toBeDisabled();
    expect(screen.getByText("View only")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview" })).not.toBeInTheDocument();
  });

  it("reads its access from editRequires and the kit's permissions", () => {
    render(
      <StaffAccessProvider access={{ can: () => false, roleLabel: "Finance" }}>
        {editor({ editRequires: "artworks.edit" })}
      </StaffAccessProvider>,
    );
    expect(screen.getByText("View only").closest("[title]")).toHaveAttribute(
      "title",
      "Your role: Finance",
    );
    expect(screen.getByLabelText("Title")).toHaveAttribute("readonly");
  });

  it("denied shows the no-access state instead of the form", () => {
    render(editor({ access: "denied", resource: "Artworks", requiredRole: "Catalogue editor" }));
    expect(screen.getByRole("heading", { level: 1, name: "Edit artwork" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(screen.getByText(/Catalogue editor/)).toBeInTheDocument();
  });

  it.each([
    ["full", {}],
    ["read-only", { access: "read-only" as const, roleLabel: "Finance" }],
    ["denied", { access: "denied" as const, resource: "Artworks" }],
  ])("has no axe violations (%s)", async (_name, over) => {
    const { container } = render(editor(over));
    expect(await axeViolations(container)).toEqual([]);
  });
});
