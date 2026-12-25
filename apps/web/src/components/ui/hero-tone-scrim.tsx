"use client";

import { useOverlayTone } from "@/components/ui/overlay-tone-context";
import { toneAwareHeroScrimGradient } from "@/lib/media/tone-aware-scrim";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  className?: string;
};

/** Left-heavy horizontal scrim tuned to the hero content-block overlay tone. */
export function HeroHorizontalScrim({ className }: Props) {
  const tone = useOverlayTone("contentBlock");
  return (
    <div
      className={cn("pointer-events-none absolute inset-0", className)}
      style={{ background: toneAwareHeroScrimGradient(tone.tone) }}
      aria-hidden
    />
  );
}
