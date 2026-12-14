/**
 * An artist's initials. They live apart from the artist card so the small frames that only need
 * the initials (the round avatar, the portrait fill) do not pull the whole card into their bundle.
 */
export function marketingArtistInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** The artist's initials on the plain surface, for an artist with no portrait and no work image. */
export function MarketingArtistInitials({ name }: { name: string }) {
  return (
    <span
      className="absolute inset-0 flex items-center justify-center bg-surface-container-low font-headline text-4xl font-medium tracking-wide text-on-surface-variant"
      data-testid="marketing-artist-initials"
      aria-hidden
    >
      {marketingArtistInitials(name)}
    </span>
  );
}
