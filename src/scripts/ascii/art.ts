import { CELL_HEIGHT, CELL_WIDTH } from "./config";
import boba from "./drawings/boba.txt?raw";
import ferris from "./drawings/ferris.txt?raw";
import lambda from "./drawings/lambda.txt?raw";
import portrait from "./drawings/portrait.txt?raw";

export type Cell = { x: number; y: number; tone: number };

export type AsciiArt = Cell[];

/**
 * Characters used in the .txt files, from darkest to brightest. They only encode
 * tone. The characters drawn on screen are the `GLYPHS` in config.ts.
 */
const TONES = ".:-=+*#%@";

/** Parses a text drawing into cells centered on the origin. */
function parseArt(source: string): AsciiArt {
    const rows = source.trimEnd().split("\n");
    const columns = Math.max(...rows.map((row) => row.length));
    return rows.flatMap((row, j) =>
        [...row].flatMap((char, i) => {
            const tone = TONES.indexOf(char);
            if (tone < 0) return [];
            return {
                x: (i + 0.5 - columns / 2) * CELL_WIDTH,
                y: (j + 0.5 - rows.length / 2) * CELL_HEIGHT,
                tone: tone / (TONES.length - 1),
            };
        }),
    );
}

/** The drawings shown on the homepage, in order. */
export const ARTS = [portrait, ferris, lambda, boba].map(parseArt);
