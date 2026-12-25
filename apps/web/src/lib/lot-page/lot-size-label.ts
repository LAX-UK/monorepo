/** "90 x 120 cm" as the catalogue prints it: "90 × 120 cm". Empty when there is no size. */
export function lotSizeLabel(dimensions: string | null | undefined): string | null {
  const text = dimensions?.trim();
  return text ? text.replace(/\s*x\s*/gi, " × ") : null;
}
