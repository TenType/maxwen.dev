/**
 * Glyphs drawn on screen, from lightest to heaviest. Each string is one level
 * of shading, and every cell picks a random character from its level.
 */
export const GLYPHS = [".", ":'", "-~", "=;", "+<>", "*?!", "λ$π", "%&", "@#"];

/** Size of a character and of the grid cell around it, in pixels. */
export const FONT_SIZE = 8.4;
export const CELL_WIDTH = 6;
export const CELL_HEIGHT = 7.5;

/** How long a drawing stays on screen before morphing into the next. */
export const HOLD_MS = 4500;
/** How long each glyph takes to move to its next position. */
export const MOVE_MS = 1300;
/** Maximum random delay before a glyph starts moving. */
export const STAGGER_MS = 500;

/** How far around the cursor glyphs are pushed away, in pixels. */
export const PUSH_RADIUS = 36;
