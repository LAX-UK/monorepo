import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui/lib/utils";
import {
  PLAIN_ACTIONS_CENTER,
  PLAIN_DENSITY,
  TITLE_ALIGN,
  TITLE_LOOKS,
  type TitleAlign,
} from "./title-look.js";
import { TitleText, type TitleTextContent } from "./title-text.js";

/**
 * The plain title: no picture, so no client code. Kept apart from the picture looks so a page
 * that only ever shows a plain title (or the legacy media band) does not pull the picture island
 * into its bundle.
 */
export function PlainTitle({
  content,
  density = "standard",
  align = "center",
  className,
}: {
  content: TitleTextContent;
  density?: keyof typeof PLAIN_DENSITY | undefined;
  align?: TitleAlign | undefined;
  className?: string | undefined;
}) {
  const styles = TITLE_LOOKS.plain;
  const textStyles =
    align === "center" ? { ...styles, actions: cn(styles.actions, PLAIN_ACTIONS_CENTER) } : styles;
  return (
    <header
      className={cn("group/title", styles.root, PLAIN_DENSITY[density], className)}
      data-variant="plain"
      data-density={density}
      data-align={align}
    >
      <div
        className={cn(
          styles.content,
          TITLE_ALIGN[align],
          align === "start" ? MARKETING_PAGE_SHELL : "mx-auto px-4",
        )}
      >
        <TitleText content={content} styles={textStyles} chipOnMedia={false} />
      </div>
    </header>
  );
}
