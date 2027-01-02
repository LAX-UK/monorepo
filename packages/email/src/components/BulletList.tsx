import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { darkClass } from "./dark-mode.js";

export type BulletListItem =
  | string
  /** `note` is a quieter line under the item. */
  | { text: string; note?: string | null | undefined };

type BulletListProps = {
  /** Each item's text is also its key. */
  items: readonly BulletListItem[];
  /** Larger text and space between items, for reasons the reader has to weigh. */
  roomy?: boolean;
};

export function BulletList({ items, roomy = false }: BulletListProps) {
  return (
    <ul className={darkClass("fg")} style={roomy ? roomyList : list}>
      {items.map((item) => {
        const { text, note } = typeof item === "string" ? { text: item, note: null } : item;
        return (
          <li key={text} {...(roomy ? { style: roomyItem } : {})}>
            {text}
            {note ? (
              <span className={darkClass("secondary")} style={noteLine}>
                {note}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

const list = {
  color: COLORS.textPrimary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "15px",
  lineHeight: "24px",
  margin: "0 0 14px",
  paddingLeft: "20px",
};

const roomyList = {
  ...list,
  color: COLORS.ink,
  fontSize: "16px",
  margin: "0 0 16px",
};

const roomyItem = { margin: "0 0 6px" };

const noteLine = {
  color: COLORS.textSecondary,
  display: "block",
  fontSize: "14px",
  lineHeight: "22px",
};
