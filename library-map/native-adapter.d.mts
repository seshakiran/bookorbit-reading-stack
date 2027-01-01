import type { LibrarySource } from "./widget.mjs";
export function createBookOrbitSource(
  request: (input: string, init?: RequestInit) => Promise<Response>,
): LibrarySource;

export function createDiscoverySource(
  request: (input: string, init?: RequestInit) => Promise<Response>,
  options?: { allowExternal?: boolean },
): LibrarySource;
