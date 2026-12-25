import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkspacePageHeader } from "../dashboard/primitives/workspace-page-header";
import { HomeSkeleton } from "./home-skeleton";

describe("Home masthead", () => {
  it("puts the eyebrow above the one h1", () => {
    render(
      <WorkspacePageHeader
        eyebrow={<p>Wednesday 9 December</p>}
        title="Home"
        description="What needs you."
      />,
    );
    const eyebrow = screen.getByText("Wednesday 9 December");
    const heading = screen.getByRole("heading", { level: 1, name: "Home" });
    expect(
      eyebrow.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("adds nothing above the title when there is no eyebrow", () => {
    render(<WorkspacePageHeader title="Home" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Home" }).previousElementSibling,
    ).toBeNull();
  });

  it("shows the title and a date placeholder above it in the loading Home", () => {
    const { container } = render(<HomeSkeleton />);
    const heading = screen.getByRole("heading", { level: 1, name: "Home" });
    const placeholder = heading.parentElement?.querySelector("p[aria-hidden='true']");
    expect(container.querySelector("time")).toBeNull();
    expect(placeholder).toBeTruthy();
    expect(placeholder?.compareDocumentPosition(heading) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("reserves the description's place while loading, and gives way to a real description", () => {
    const { container, rerender } = render(
      <WorkspacePageHeader title="Home" descriptionSkeleton={<span data-testid="ph" />} />,
    );
    expect(screen.getByTestId("ph")).toBeTruthy();
    rerender(
      <WorkspacePageHeader
        title="Home"
        description="What needs you."
        descriptionSkeleton={<span data-testid="ph" />}
      />,
    );
    expect(screen.queryByTestId("ph")).toBeNull();
    expect(container.textContent).toContain("What needs you.");
  });
});
