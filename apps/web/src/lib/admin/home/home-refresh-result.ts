import type * as React from "react";

/**
 * What asking a block again gives back. A failed read keeps the figures on screen (the block says
 * so in its caption); an ended session sends the person to sign in; "gone" is a block this person
 * no longer has.
 */
export type HomeRefreshResult =
  | { status: "ready"; node: React.ReactNode }
  | { status: "failed" }
  | { status: "signedOut" }
  | { status: "gone" };

/** Asks the server to draw one block again for the URL's state. */
export type RefreshHomeBlock = (blockId: string, state: unknown) => Promise<HomeRefreshResult>;
