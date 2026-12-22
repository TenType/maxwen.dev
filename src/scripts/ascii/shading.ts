import { GLYPHS } from "./config";

export type ColorName = "accent" | "fg";

export type Theme = { colors: Record<ColorName, string>; dark: boolean };

export type Glyph = { char: string; color: ColorName; alpha: number };

const LEVELS = GLYPHS.map((level) => [...level]);

const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/**
 * Picks a glyph for a cell given its tone, from 0 (black) to 1 (white). Heavy
 * glyphs look bright on a dark page but dark on a light one, so the tone is
 * inverted in light mode to avoid a photo negative.
 */
export function shade(tone: number, { dark }: Theme): Glyph {
    const ink = dark ? tone : 1 - tone;
    return {
        char: pick(LEVELS[Math.round(ink * (LEVELS.length - 1))]),
        color: Math.random() < (ink - 0.5) * 1.4 ? "fg" : "accent",
        alpha: Math.min(1, 0.5 + 0.7 * ink),
    };
}
