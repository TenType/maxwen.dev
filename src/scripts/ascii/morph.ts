import type { AsciiArt, Cell } from "./art";
import { FONT_SIZE, HOLD_MS, MOVE_MS, STAGGER_MS } from "./config";
import { matchPoints } from "./match";
import { shade, type Glyph, type Theme } from "./shading";

type Particle = {
    /** Resting position, before the pointer pushes the particle away. */
    x: number;
    y: number;
    /** Offset from the resting position. */
    dx: number;
    dy: number;
    alpha: number;
    glyph: Glyph;
    /** Where the particle was when the current morph started. */
    from: { x: number; y: number; alpha: number };
    cell: Cell;
    /** Glyph to switch to halfway through the current morph. */
    next: Glyph | null;
    delay: number;
    /** Fades out during the current morph because its cell is already taken. */
    retired: boolean;
};

export type AsciiMorphOptions = {
    arts: AsciiArt[];
    theme: Theme;
    fontFamily: string;
    scale?: number;
    animate?: boolean;
};

const WIDTH = 440;
const HEIGHT = 400;
const PAD = 110;
const FULL_WIDTH = WIDTH + PAD * 2;
const FULL_HEIGHT = HEIGHT + PAD * 2;

const MORPH_MS = MOVE_MS + STAGGER_MS;

const POINTER_RADIUS = 80;
const POINTER_PUSH = 46;
const POINTER_EASE_MS = 70;
const SWAP_CHANCE = 0.001;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const easeInOut = (t: number) =>
    t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

/** Draws `arts` on a canvas one at a time, morphing each into the next. */
export function mountAsciiMorph(
    canvas: HTMLCanvasElement,
    { arts, theme, fontFamily, scale = 1, animate = true }: AsciiMorphOptions,
) {
    const ctx = canvas.getContext("2d")!;
    let index = 0;
    /** Time since the current morph started. */
    let clock = MORPH_MS;
    let pointer: { x: number; y: number } | null = null;
    let frameId = 0;
    let last = 0;
    let visible = false;

    let particles = arts[0].map((cell): Particle => {
        const glyph = shade(cell.tone, theme);
        const angle = Math.random() * Math.PI * 2;
        const offset = animate ? 10 + Math.random() * 30 : 0;
        return {
            x: cell.x,
            y: cell.y,
            dx: Math.cos(angle) * offset,
            dy: Math.sin(angle) * offset,
            alpha: glyph.alpha,
            glyph,
            from: { x: cell.x, y: cell.y, alpha: glyph.alpha },
            cell,
            next: null,
            delay: 0,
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
                const particle = moved.has(source) ? { ...source } : source;
                const alpha = moved.has(source) ? 0 : source.glyph.alpha;
                const retired = filled.has(cell);
                moved.add(source);
                filled.add(cell);
                return Object.assign(particle, {
                    from: { x: source.cell.x, y: source.cell.y, alpha },
                    cell,
                    next: shade(cell.tone, theme),
                    delay: Math.random() * STAGGER_MS,
                    retired,
                });
            },
        );
    };

    const updateMorph = () => {
        for (const p of particles) {
            const t = easeInOut(clamp01((clock - p.delay) / MOVE_MS));
            if (p.next && t >= 0.5) {
                p.glyph = p.next;
                p.next = null;
            }
            const alpha = p.retired ? 0 : (p.next ?? p.glyph).alpha;
            p.x = lerp(p.from.x, p.cell.x, t);
            p.y = lerp(p.from.y, p.cell.y, t);
            p.alpha = lerp(p.from.alpha, alpha, t);
        }
        if (clock >= MORPH_MS) particles = particles.filter((p) => !p.retired);
    };

    const updateOffsets = (dt: number) => {
        const k = 1 - Math.exp(-dt / POINTER_EASE_MS);
        const rect = canvas.getBoundingClientRect();
        const mx = pointer
            ? (pointer.x - rect.left) / scale - FULL_WIDTH / 2
            : Infinity;
        const my = pointer
            ? (pointer.y - rect.top) / scale - FULL_HEIGHT / 2
            : Infinity;
        for (const p of particles) {
            const dx = p.x - mx;
            const dy = p.y - my;
            const d = Math.hypot(dx, dy);
            let push = 0;
            if (d < POINTER_RADIUS) {
                const f = 1 - d / POINTER_RADIUS;
                push = (POINTER_PUSH * f * f * (3 - 2 * f)) / (d || 1);
            }
            p.dx += ((push && dx * push) - p.dx) * k;
            p.dy += ((push && dy * push) - p.dy) * k;
        }
    };

    const draw = () => {
        const ratio = (window.devicePixelRatio || 1) * scale;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, FULL_WIDTH, FULL_HEIGHT);
        ctx.translate(FULL_WIDTH / 2, FULL_HEIGHT / 2);
        ctx.font = `500 ${FONT_SIZE}px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const p of particles) {
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = theme.colors[p.glyph.color];
            ctx.fillText(p.glyph.char, p.x + p.dx, p.y + p.dy);
        }
        ctx.globalAlpha = 1;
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
        updateOffsets(dt);
        draw();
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

    const resize = () => {
        const ratio = window.devicePixelRatio || 1;
        canvas.style.width = `${FULL_WIDTH * scale}px`;
        canvas.style.height = `${FULL_HEIGHT * scale}px`;
        canvas.style.margin = `${-PAD * scale}px`;
        canvas.width = FULL_WIDTH * scale * ratio;
        canvas.height = FULL_HEIGHT * scale * ratio;
        draw();
    };

    const onPointerMove = (e: PointerEvent) => {
        pointer = { x: e.clientX, y: e.clientY };
    };
    const onPointerLeave = () => {
        pointer = null;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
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
            updateMorph();
            for (const p of particles) p.dx = p.dy = 0;
            draw();
        },
    };
}
