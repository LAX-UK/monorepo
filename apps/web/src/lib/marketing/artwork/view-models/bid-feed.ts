export function maskPaddleFromBidderId(bidderId: string): string {
  const tail = bidderId.replace(/-/g, "").slice(-4).toUpperCase();
  return tail ? `Paddle#•••${tail}` : "Paddle#—";
}
