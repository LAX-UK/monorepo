/** @vitest-environment jsdom */
import { PageTransition } from "@/components/layout/page-transition";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Boundary = Record<string, unknown>;
const boundaries = vi.hoisted(() => [] as Boundary[]);

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const ViewTransition = (props: Boundary & { children?: ReactNode }) => {
    const { children, ...rest } = props;
    boundaries.push(rest);
    return children;
  };
  return { ...actual, default: { ...actual, ViewTransition }, ViewTransition };
});

describe("PageTransition", () => {
  beforeEach(() => {
    boundaries.length = 0;
  });

  it("fades the page out and in, and does nothing else", () => {
    render(
      <PageTransition>
        <p>The page</p>
      </PageTransition>,
    );
    expect(screen.getByText("The page")).toBeInTheDocument();
    // `default="none"`: no update, share or other animation; the classes are the CSS's hooks
    // (`marketing-header.css`).
    expect(boundaries).toEqual([{ default: "none", enter: "lax-page-in", exit: "lax-page-out" }]);
  });
});
