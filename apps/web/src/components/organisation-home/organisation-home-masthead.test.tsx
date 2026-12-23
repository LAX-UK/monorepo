import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DashboardEyebrowSkeleton } from "../dashboard/primitives/dashboard-eyebrow-skeleton";
import { WorkspacePageHeader } from "../dashboard/primitives/workspace-page-header";
import { HomeSkeleton } from "./home-skeleton";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("Home masthead", () => {
  it("puts the eyebrow above the one h1 inside the header's title column", () => {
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
    expect(eyebrow.parentElement?.parentElement).toBe(heading.parentElement);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("adds nothing above the title when there is no eyebrow", () => {
    const { container } = render(<WorkspacePageHeader title="Home" />);
    expect(container.querySelector(".mb-1")).toBeNull();
  });

  it("holds the date line's height while loading, without drawing a date", () => {
    const { container } = render(<DashboardEyebrowSkeleton />);
    expect(container.firstElementChild?.className).toContain("h-4");
    expect(container.textContent).toBe("");
  });

  it("shows the title and a date placeholder in the loading Home", () => {
    const { container } = render(<HomeSkeleton />);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeTruthy();
    expect(container.querySelector("time")).toBeNull();
    expect(container.querySelector("h1")?.parentElement?.firstElementChild?.className).toContain(
      "mb-1",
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
