import { createContext } from "react";

/**
 * Opens the side's Production card, where the screen has one (the orders
 * screen). The Funds detail shows its Production button only when this is given.
 */
export const OpenProductionContext = createContext<(() => void) | undefined>(undefined);
