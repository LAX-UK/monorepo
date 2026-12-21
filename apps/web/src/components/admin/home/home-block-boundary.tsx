"use client";

import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";

type Props = {
  /** What stands in for the block when drawing it throws: its own "could not load" with Try again. */
  fallback: ReactNode;
  /**
   * Changes with every request of Home. A failure belongs to the request that raised it, so when
   * the key changes (Try again is the same page asked again) the failure is cleared and the block
   * is drawn afresh.
   */
  resetKey?: string | number;
  children: ReactNode;
};

type State = {
  error: (Error & { digest?: string }) | null;
  /** The key the error was raised under. */
  resetKey: string | number | undefined;
};

/** A redirect or not-found raised below the boundary: the framework's, not a failure. */
const isFrameworkSignal = (error: { digest?: string }) =>
  typeof error.digest === "string" && error.digest.startsWith("NEXT_");

/**
 * One block's own safety net: if drawing it throws, only that block is replaced and the rest of
 * Home stays. A redirect or not-found raised below it is the framework's, not a failure, so it is
 * passed on untouched.
 */
export class HomeBlockBoundary extends Component<Props, State> {
  override state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error & { digest?: string }): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.resetKey) return null;
    return { error: null, resetKey: props.resetKey };
  }

  override componentDidCatch(error: Error & { digest?: string }, info: ErrorInfo): void {
    if (isFrameworkSignal(error)) return;
    console.error("Home block failed", error.digest ?? error.message, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error) {
      if (isFrameworkSignal(error)) throw error;
      return this.props.fallback;
    }
    return this.props.children;
  }
}
