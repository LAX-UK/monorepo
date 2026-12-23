const LOT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a contact link or form value is shaped like a lot id (a uuid). */
export function isLotId(value: string): boolean {
  return LOT_ID.test(value);
}
