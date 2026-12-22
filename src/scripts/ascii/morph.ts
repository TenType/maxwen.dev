import type { AsciiArt, Cell } from "./art";
import { FONT_SIZE, HOLD_MS, MOVE_MS, PUSH_RADIUS, STAGGER_MS } from "./config";
import { matchPoints } from "./match";
import { shade, type Glyph, type Theme } from "./shading";

type Point = { x: number; y: number };

type Particle = {
    /** Position within the drawing, or on the way to it during a morph. */
    x: number;
    y: number;
    /** How far the pointer has pushed the particle, until the next morph. */
    pushX: number;
    pushY: number;
    /** Drawn offset from the position, which eases towards the push. */
    dx: number;
    dy: number;
    /** Distance the pointer keeps from the particle, varied to look loose. */
    reach: number;
    alpha: number;
    glyph: Glyph;
    /** Where the particle was when the current morph started. */
    from: Point & { alpha: number };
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

const PUSH_EASE_MS = 50;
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
    let pointer: Point | null = null;
    /** Where the pointer was when it last pushed the particles. */
    let lastPointer: Point | null = null;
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
            pushX: 0,
            pushY: 0,
            dx: Math.cos(angle) * offset,
            dy: Math.sin(angle) * offset,
            reach: PUSH_RADIUS * (0.6 + Math.random() * 0.4),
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
        // Set off from wherever the pointer left each particle.
        for (const p of particles) {
            p.x += p.dx;
            p.y += p.dy;
            p.dx = p.dy = p.pushX = p.pushY = 0;
        }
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
                    from: { x: source.x, y: source.y, alpha },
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

    /** Shoves particles out of the way along the pointer's latest path. */
    const pushParticles = () => {
        if (!pointer || pointer === lastPointer) return;
        const rect = canvas.getBoundingClientRect();
        const toCanvas = ({ x, y }: Point) => ({
            x: (x - rect.left) / scale - FULL_WIDTH / 2,
            y: (y - rect.top) / scale - FULL_HEIGHT / 2,
        });
        const from = toCanvas(lastPointer ?? pointer);
        const to = toCanvas(pointer);
        lastPointer = pointer;
        // Move in small steps so that a fast pointer doesn't skip particles.
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        const steps = Math.max(1, Math.ceil(distance / (PUSH_RADIUS / 4)));
        for (let i = 1; i <= steps; i++) {
            const x = lerp(from.x, to.x, i / steps);
            const y = lerp(from.y, to.y, i / steps);
            for (const p of particles) {
                const dx = p.x + p.pushX - x;
                const dy = p.y + p.pushY - y;
                const d = Math.hypot(dx, dy) || 1;
                if (d >= p.reach) continue;
                p.pushX += dx * (p.reach / d - 1);
                p.pushY += dy * (p.reach / d - 1);
            }
        }
    };

    const easeOffsets = (dt: number) => {
        const k = 1 - Math.exp(-dt / PUSH_EASE_MS);
        for (const p of particles) {
            p.dx += (p.pushX - p.dx) * k;
            p.dy += (p.pushY - p.dy) * k;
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
        pushParticles();
        easeOffsets(dt);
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
        pointer = lastPointer = null;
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
            for (const p of particles) p.dx = p.dy = p.pushX = p.pushY = 0;
            draw();
        },
    };
}
