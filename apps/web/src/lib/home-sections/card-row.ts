/**
 * The grid of a row of two or three sale cards. A phone stacks them; from 768px two cards are
 * two columns and three are three. `threeFrom: "lg"` keeps three cards at two columns until
 * 1024px, for cards whose content (a strip of lot links) needs the width.
 */
const COLUMNS = {
  md: { 2: "md:grid-cols-2", 3: "md:grid-cols-3" },
  lg: { 2: "md:grid-cols-2", 3: "md:grid-cols-2 lg:grid-cols-3" },
} as const;

export type CardRowCount = 2 | 3;

export function cardRowCount(cards: number): CardRowCount {
  return cards === 2 ? 2 : 3;
}

export function cardRowColumns(cards: number, threeFrom: "md" | "lg" = "md"): string {
  return COLUMNS[threeFrom][cardRowCount(cards)];
}
