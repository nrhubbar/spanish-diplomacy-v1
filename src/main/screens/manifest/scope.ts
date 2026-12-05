import { createContext } from "react";
import type { ManifestContext } from "./context";

/** The screen's context for the tree's nodes, which the library renders itself and so cannot be handed props. */
export const ManifestScope = createContext<ManifestContext | undefined>(undefined);
