export type Point = { x: number; y: number };

const STRIPS = 24;

/** Orders points by vertical strips of equal size, then top to bottom. */
function spatialOrder<T extends Point>(points: T[]): T[] {
    const size = Math.ceil(points.length / STRIPS);
    const byX = points.toSorted((a, b) => a.x - b.x);
    return Array.from({ length: STRIPS }, (_, i) =>
        byX.slice(i * size, (i + 1) * size).sort((a, b) => a.y - b.y),
    ).flat();
}

/**
 * Pairs every source with a target in roughly the same relative position, so
 * that a shape flows into the next instead of scattering. When the counts
 * differ, points on the smaller side are shared by several pairs.
 */
export function matchPoints<S extends Point, T extends Point>(
    sources: S[],
    targets: T[],
): [S, T][] {
    const from = spatialOrder(sources);
    const to = spatialOrder(targets);
    const count = Math.max(from.length, to.length);
    return Array.from({ length: count }, (_, i) => [
        from[Math.floor((i * from.length) / count)],
        to[Math.floor((i * to.length) / count)],
    ]);
}
