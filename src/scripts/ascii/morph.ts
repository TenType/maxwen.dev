import type { AsciiArt, Cell } from "./art";
import {
    CELL_HEIGHT,
    CELL_WIDTH,
    FONT_SIZE,
    HOLD_MS,
    MOVE_MS,
    PUSH_RADIUS,
    STAGGER_MS,
} from "./config";
import { matchPoints, type Point } from "./match";
import { shade, type Glyph, type Theme } from "./shading";

type Particle = {
    x: number;
    y: number;
    /** Drawn offset from the position, which eases to zero after a push. */
    dx: number;
    dy: number;
    /** Distance the pointer keeps from the particle, varied to look loose. */
    reach: number;
    alpha: number;
    glyph: Glyph;
    /** Where the particle set off from, and its alpha before the morph. */
    from: Point & { alpha: number };
    cell: Cell;
    /** Glyph to switch to halfway through the current morph. */
    next: Glyph | null;
    delay: number;
    /** Whether the pointer has stopped the particle until the next morph. */
    stopped: boolean;
    /** Fades out during the current morph because its cell is already taken. */
    retired: boolean;
};

type AsciiMorphOptions = {
    arts: AsciiArt[];
    theme: Theme;
    scale: number;
    animate: boolean;
};

/** Space around the drawings for glyphs that are pushed out of them. */
const PAD = 110;
const WIDTH = 440 + PAD * 2;
const HEIGHT = 400 + PAD * 2;

const MORPH_MS = MOVE_MS + STAGGER_MS;

const PUSH_EASE_MS = 50;
/** Progress at which a particle is visibly moving, so the pointer stops it. */
const MOVING = 0.05;
/** Closest that a pushed particle gets to its neighbors before moving them. */
const SPACING = Math.min(CELL_WIDTH, CELL_HEIGHT) * 0.9;
/** How far from the pointer particles can still be moved by their neighbors. */
const NUDGE_RADIUS = PUSH_RADIUS * 3;
const SWAP_CHANCE = 0.001;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const easeInOut = (t: number) =>
    t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

/** Draws `arts` on a canvas one at a time, morphing each into the next. */
export function mountAsciiMorph(
    canvas: HTMLCanvasElement,
    { arts, theme, scale, animate }: AsciiMorphOptions,
) {
    const ctx = canvas.getContext("2d")!;
    let index = 0;
    /** Time since the current morph started. */
    let clock = MORPH_MS;
    let pointer: Point | null = null;
    /** Where the pointer was when it last pushed the particles. */
    let lastPointer: Point | null = null;
    let frameId = 0;
    let last = 0;
    let visible = false;
    /** Canvas pixels per unit of the drawing, as of the last resize. */
    let ratio = 0;

    let particles = arts[0].map((cell): Particle => {
        const glyph = shade(cell.tone, theme);
        const angle = Math.random() * Math.PI * 2;
        const offset = animate ? 10 + Math.random() * 30 : 0;
        return {
            x: cell.x,
            y: cell.y,
            dx: Math.cos(angle) * offset,
            dy: Math.sin(angle) * offset,
            reach: PUSH_RADIUS * (0.6 + Math.random() * 0.4),
            alpha: glyph.alpha,
            glyph,
            from: { x: cell.x, y: cell.y, alpha: glyph.alpha },
            cell,
            next: null,
            delay: 0,
            stopped: false,
            retired: false,
        };
    });

    const morphToNext = () => {
        index = (index + 1) % arts.length;
        clock = 0;
        const moved = new Set<Particle>();
        const filled = new Set<Cell>();
        particles = matchPoints(particles, arts[index]).map(
            ([source, cell]) => {
                // A source shared by several cells splits into faded-in copies.
                const split = moved.has(source);
                const particle = split ? { ...source } : source;
                const alpha = split ? 0 : source.glyph.alpha;
                const retired = filled.has(cell);
                moved.add(source);
                filled.add(cell);
                return Object.assign(particle, {
                    alpha,
                    from: { x: source.x, y: source.y, alpha },
                    cell,
                    next: shade(cell.tone, theme),
                    delay: Math.random() * STAGGER_MS,
                    stopped: false,
                    retired,
                });
            },
        );
    };

    /** How far a particle is through the current morph, from 0 to 1. */
    const progress = (p: Particle) =>
        easeInOut(clamp01((clock - p.delay) / MOVE_MS));

    const updateMorph = () => {
        for (const p of particles) {
            const t = progress(p);
            if (p.next && t >= 0.5) {
                p.glyph = p.next;
                p.next = null;
            }
            const alpha = p.retired ? 0 : (p.next ?? p.glyph).alpha;
            p.alpha = lerp(p.from.alpha, alpha, t);
            if (p.stopped) continue;
            p.x = lerp(p.from.x, p.cell.x, t);
            p.y = lerp(p.from.y, p.cell.y, t);
        }
        if (clock >= MORPH_MS) particles = particles.filter((p) => !p.retired);
    };

    /**
     * Pushes a particle that is too close to a point out to the given distance,
     * without making it late for its cell. Returns whether it was pushed.
     */
    const pushAway = (p: Particle, point: Point, distance: number) => {
        const dx = p.x - point.x;
        const dy = p.y - point.y;
        const d = Math.hypot(dx, dy);
        if (d >= distance || d === 0) return false;
        const x = dx * (distance / d - 1);
        const y = dy * (distance / d - 1);
        p.x += x;
        p.y += y;
        p.dx -= x;
        p.dy -= y;
        const t = progress(p);
        if (t < 1) {
            p.from.x += x / (1 - t);
            p.from.y += y / (1 - t);
        }
        return true;
    };

    /**
     * Pushes particles away from the pointer, along with any in their way. Only
     * the ones pushed directly stop, or else the pile would keep growing.
     */
    const pushFrom = (point: Point) => {
        const pushed = new Set<Particle>();
        const solid = particles.filter((p) => !p.retired);
        for (const p of solid) {
            if (!pushAway(p, point, p.reach)) continue;
            if (progress(p) >= MOVING) p.stopped = true;
            pushed.add(p);
        }
        if (!pushed.size) return;
        // Work outwards so that a push travels through a pile in one pass.
        const nearby = solid
            .map((p) => ({ p, d: Math.hypot(p.x - point.x, p.y - point.y) }))
            .filter(({ d }) => d < NUDGE_RADIUS)
            .sort((a, b) => a.d - b.d);
        nearby.forEach(({ p, d }, i) => {
            if (!pushed.has(p)) return;
            for (let j = i + 1; j < nearby.length; j++) {
                const other = nearby[j];
                if (other.d - d >= SPACING) break;
                if (pushAway(other.p, p, SPACING)) pushed.add(other.p);
            }
        });
    };

    const followPointer = () => {
        if (!pointer || pointer === lastPointer) return;
        const rect = canvas.getBoundingClientRect();
        const toCanvas = ({ x, y }: Point) => ({
            x: (x - rect.left) / scale - WIDTH / 2,
            y: (y - rect.top) / scale - HEIGHT / 2,
        });
        const from = toCanvas(lastPointer ?? pointer);
        const to = toCanvas(pointer);
        lastPointer = pointer;
        // Move in small steps so that a fast pointer doesn't skip particles.
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        const steps = Math.max(1, Math.ceil(distance / (PUSH_RADIUS / 4)));
        for (let i = 1; i <= steps; i++) {
            pushFrom({
                x: lerp(from.x, to.x, i / steps),
                y: lerp(from.y, to.y, i / steps),
            });
        }
    };

    const easeOffsets = (dt: number) => {
        const k = Math.exp(-dt / PUSH_EASE_MS);
        for (const p of particles) {
            p.dx *= k;
            p.dy *= k;
        }
    };

    const draw = () => {
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, WIDTH, HEIGHT);
        ctx.translate(WIDTH / 2, HEIGHT / 2);
        ctx.font = `500 ${FONT_SIZE}px ${theme.fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = theme.color;
        for (const p of particles) {
            ctx.globalAlpha = p.alpha;
            ctx.fillText(p.glyph.char, p.x + p.dx, p.y + p.dy);
        }
    };

    const currentRatio = () => window.devicePixelRatio * scale;

    const resize = () => {
        ratio = currentRatio();
        canvas.style.width = `${WIDTH * scale}px`;
        canvas.style.height = `${HEIGHT * scale}px`;
        canvas.style.margin = `${-PAD * scale}px`;
        canvas.width = WIDTH * ratio;
        canvas.height = HEIGHT * ratio;
        draw();
    };

    const step = (now: number) => {
        const dt = last ? Math.min(64, now - last) : 16;
        last = now;
        const morphing = clock < MORPH_MS;
        clock += dt;
        if (morphing) {
            updateMorph();
        } else if (clock >= MORPH_MS + HOLD_MS && arts.length > 1) {
            morphToNext();
        } else {
            for (const p of particles) {
                if (Math.random() < SWAP_CHANCE) {
                    p.glyph = shade(p.cell.tone, theme);
                }
            }
        }
        followPointer();
        easeOffsets(dt);
        if (ratio !== currentRatio()) resize();
        else draw();
        frameId = requestAnimationFrame(step);
    };

    const start = () => {
        if (frameId || !visible || !animate) return;
        last = 0;
        frameId = requestAnimationFrame(step);
    };

    const stop = () => {
        cancelAnimationFrame(frameId);
        frameId = 0;
    };

    // The pixel ratio changes when zooming or moving to another display. Without
    // an animation running, nothing else would notice.
    window.addEventListener("resize", () => {
        if (ratio !== currentRatio()) resize();
    });
    window.addEventListener("pointermove", (e) => {
        pointer = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener("pointerleave", () => {
        pointer = lastPointer = null;
    });
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
    }).observe(canvas);
    resize();

    return {
        setTheme(next: Theme) {
            theme = next;
            for (const p of particles) {
                const glyph = shade(p.cell.tone, theme);
                if (p.next) {
                    p.next = glyph;
                } else {
                    p.glyph = glyph;
                    if (clock >= MORPH_MS) p.alpha = glyph.alpha;
                }
            }
            draw();
        },
        setScale(next: number) {
            scale = next;
            resize();
        },
        setAnimate(next: boolean) {
            animate = next;
            if (animate) {
                start();
                return;
            }
            stop();
            clock = MORPH_MS;
            for (const p of particles) {
                p.dx = p.dy = 0;
                p.stopped = false;
            }
            updateMorph();
            draw();
        },
    };
}
