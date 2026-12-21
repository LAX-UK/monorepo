"use client";

import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";

type Props = {
  /** What stands in for the block when drawing it throws: its own "could not load" with Try again. */
  fallback: ReactNode;
  children: ReactNode;
};

type State = { error: (Error & { digest?: string }) | null };

/**
 * One block's own safety net: if drawing it throws, only that block is replaced and the rest of
 * Home stays. A redirect or not-found raised below it is the framework's, not a failure, so it is
 * passed on untouched.
 */
export class HomeBlockBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error & { digest?: string }): State {
    return { error };
  }

  override componentDidCatch(error: Error & { digest?: string }, info: ErrorInfo): void {
    console.error("Home block failed", error.digest ?? error.message, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error) {
      if (typeof error.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
      return this.props.fallback;
    }
    return this.props.children;
  }
}
