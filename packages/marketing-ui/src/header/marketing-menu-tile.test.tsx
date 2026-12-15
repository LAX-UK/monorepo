import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingMenuTile } from "./marketing-menu-tile.js";
import { MenuTilePicture } from "./menu-tile-picture.js";

const LONG = "Old Masters and British Pictures from the Collection of a Distinguished Family";

function renderTile(props: Partial<React.ComponentProps<typeof MarketingMenuTile>> = {}) {
  return render(
    <MarketingMenuTile
      href="/sales/old-masters"
      title="Old Masters"
      picture={<MenuTilePicture fit="cover" src="/c.webp" label="Sale cover" />}
      linkAttributes={{ "data-megamenu-link": "" }}
      {...props}
    />,
  );
}

describe("MarketingMenuTile", () => {
  it("is one link named by its title, marked as a menu link", () => {
    renderTile({ lines: ["Sat 19 Dec, 11:00 GMT", "Paintings · Online"] });
    const link = screen.getByRole("link", { name: "Old Masters" });
    expect(link).toHaveAttribute("href", "/sales/old-masters");
    expect(link.hasAttribute("data-megamenu-link")).toBe(true);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("hides the picture from screen readers", () => {
    const { container } = renderTile();
    const frame = container.querySelector("[data-tile-picture]")?.parentElement as HTMLElement;
    expect(frame).toHaveAttribute("aria-hidden", "true");
  });

  it("clamps the title to two lines and keeps the whole title in the DOM", () => {
    renderTile({ title: LONG });
    const link = screen.getByRole("link", { name: LONG });
    expect(link.closest(".line-clamp-2")).not.toBeNull();
    expect(link).toHaveTextContent(LONG);
  });

  it("shows up to two quiet lines of one line each, and skips empty ones", () => {
    renderTile({ lines: ["One", null, "Three"] });
    expect(screen.getByText("One")).toHaveClass("line-clamp-1");
    expect(screen.getByText("Three")).toBeInTheDocument();
    renderTile({ lines: ["a", "b", "c"], title: "Other", href: "/o" });
    expect(screen.queryByText("c")).toBeNull();
  });

  it("puts an optional status after the link, on the text line and not over the picture", () => {
    const { container } = renderTile({ status: <span>Live</span>, lines: ["Closes in 2 hours"] });
    const status = screen.getByText("Live");
    const picture = container.querySelector("[aria-hidden]") as HTMLElement;
    expect(picture.contains(status)).toBe(false);
    const tile = screen.getByTestId("marketing-menu-tile");
    const text = within(tile).getByRole("link").compareDocumentPosition(status);
    expect(text & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("uses the 152px width, 4:5 frame and plain frame, or the work mat when asked", () => {
    const { container, unmount } = renderTile();
    expect(screen.getByTestId("marketing-menu-tile")).toHaveClass("w-[152px]");
    expect(container.querySelector(".aspect-\\[4\\/5\\]")).not.toBeNull();
    expect(container.querySelector(".marketing-work-mat")).toBeNull();
    unmount();
    const mat = renderTile({ onMat: true });
    expect(mat.container.querySelector(".marketing-work-mat")).not.toBeNull();
  });
});
