/** Up to here a window takes the whole width. Styles have to repeat it, and tests/e2e/breakpoint.spec.ts compares them. */
const LIMIT = 860;
export const NARROW = `(max-width: ${LIMIT}px)`;
export const WIDE = `(min-width: ${LIMIT + 1}px)`;
