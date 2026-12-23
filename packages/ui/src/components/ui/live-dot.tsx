import { cn } from "../../lib/utils.js";

type LiveDotProps = {
  className?: string;
  /** Outer pulse ring size */
  size?: "sm" | "md";
  /**
   * Breathe while the thing is live: the kit's one live-dot pulse (`.lax-live-dot-pulse`, opacity
   * only, every `--lax-motion-pulse`), still under reduced motion.
   */
  pulse?: boolean;
};

const outer = {
  sm: "size-3.5",
  md: "size-5",
} as const;

const inner = {
  sm: "size-2",
  md: "size-2.5",
} as const;

export function LiveDot({ className = "", size = "md", pulse = false }: LiveDotProps) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        pulse && "lax-live-dot-pulse",
        className,
      )}
      aria-hidden
    >
      <span
        className={cn("absolute inline-flex rounded-full bg-live-red opacity-[0.05]", outer[size])}
        aria-hidden
      />
      <span
        className={cn("relative inline-flex rounded-full bg-live-red opacity-[0.78]", inner[size])}
        aria-hidden
      />
    </span>
  );
}
