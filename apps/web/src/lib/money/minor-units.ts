import { parseMoneyToMinorUnits } from "@auction/domain";

const DECIMAL = /^\d+(\.\d+)?$/;

/**
 * Minor units of a decimal money string such as "1250.50", read from the digits so no float
 * rounding is involved. A malformed or negative amount gives `null`, so a caller can skip it
 * instead of failing the render.
 */
export function parseDecimalMinorUnits(raw: string | null | undefined): bigint | null {
  const text = raw?.trim();
  if (!text || !DECIMAL.test(text)) return null;
  return parseMoneyToMinorUnits(text);
}
