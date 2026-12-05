/// <reference types="node" />
import { existsSync } from "node:fs";

/**
 * Whether the built site has a page at `path` (e.g. `/heic-to-jpg/`): the registry's liveness as
 * built, since `pnpm test:e2e` builds dist/ first. Specs of a tool that isn't live in this release
 * skip themselves.
 */
export const isBuilt = (path: string): boolean => existsSync(`dist${path}index.html`);
