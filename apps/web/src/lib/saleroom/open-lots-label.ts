/** How the public sale pages say how many lots are open for bidding: "1 open lot", "12 open lots". */
export function formatOpenLotsLabel(count: number): string {
  return count === 1 ? "1 open lot" : `${count.toLocaleString("en-GB")} open lots`;
}
