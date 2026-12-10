/**
 * Where the screen changes shape, shared with the stylesheet (`styles/_tokens.scss`:
 * `$docked-width`, `$bp-docked`). From `dockedWidth`, or any landscape screen, the map and the
 * cards sit side by side; below it a card covers the map.
 */
export const dockedWidth = 900;

export const dockedQuery = `(min-width: ${String(dockedWidth)}px), (orientation: landscape)`;
