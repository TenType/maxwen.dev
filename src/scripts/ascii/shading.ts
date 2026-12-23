import { GLYPHS } from "./config";

export type Theme = { color: string; fontFamily: string; dark: boolean };

export type Glyph = { char: string; alpha: number };

const LEVELS = GLYPHS.map((level) => [...level]);

/**
 * Picks a glyph for a cell given its tone, from 0 (black) to 1 (white). Heavy
 * glyphs look bright on a dark page but dark on a light one, so the tone is
 * inverted in light mode to avoid a photo negative.
 */
export function shade(tone: number, { dark }: Theme): Glyph {
    const ink = dark ? tone : 1 - tone;
    const chars = LEVELS[Math.round(ink * (LEVELS.length - 1))];
    return {
        char: chars[Math.floor(Math.random() * chars.length)],
        alpha: Math.min(1, 0.3 + 0.7 * ink),
    };
}
