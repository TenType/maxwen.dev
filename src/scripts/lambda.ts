type Stroke = { p: [number, number]; q: [number, number]; w: number };

type Particle = {
    hx: number;
    hy: number;
    x: number;
    y: number;
    ch: string;
    ci: number;
    a: number;
};

export type LambdaOptions = {
    colors: string[];
    glyphs: string[];
    fontFamily: string;
    scale?: number;
    animate?: boolean;
};

const WIDTH = 440;
const HEIGHT = 400;
const PAD = 110;
const RADIUS = 80;
const PUSH = 46;
const EASE_MS = 70;
const SWAP_CHANCE = 0.001;

const STROKES: Stroke[] = [
    { p: [-0.4, 0.8], q: [0.64, -0.8], w: 0.205 },
    { p: [0.09, 0.02], q: [-0.58, -0.8], w: 0.185 },
    { p: [-0.72, 0.72], q: [-0.4, 0.8], w: 0.14 },
];

const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

function strokeDistance(x: number, y: number, { p, q, w }: Stroke) {
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const t = Math.max(
        0,
        Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy)),
    );
    return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) - w;
}

function buildParticles(
    width: number,
    height: number,
    pad: number,
    scale: number,
    glyphs: string[],
    colorCount: number,
) {
    const size = Math.min(width / 1.6, height / 1.75);
    const particles: Particle[] = [];
    for (let y = 6 * scale; y < height; y += 13 * scale) {
        for (let x = 5 * scale; x < width; x += 10 * scale) {
            const px = (x - width / 2) / size;
            const py = -(y - height / 2) / size;
            if (py < -0.8 || py > 0.9) continue;
            const d = Math.min(
                ...STROKES.map((s) => strokeDistance(px, py, s)),
            );
            if (d >= 0) continue;
            const hx = x + pad;
            const hy = y + pad;
            const angle = Math.random() * Math.PI * 2;
            const offset = 10 + Math.random() * 30;
            particles.push({
                hx,
                hy,
                x: hx + Math.cos(angle) * offset,
                y: hy + Math.sin(angle) * offset,
                ch: pick(glyphs),
                ci: Math.floor(Math.random() * colorCount),
                a: d < -0.04 ? 1 : 0.5,
            });
        }
    }
    return particles;
}

export function mountLambda(
    canvas: HTMLCanvasElement,
    { colors, glyphs, fontFamily, scale = 1, animate = true }: LambdaOptions,
) {
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(WIDTH * scale);
    const height = Math.round(HEIGHT * scale);
    const pad = Math.round(PAD * scale);
    const radius = RADIUS * scale;
    const push = PUSH * scale;
    const canvasWidth = width + pad * 2;
    const canvasHeight = height + pad * 2;
    const font = `500 ${Math.round(13 * scale)}px ${fontFamily}`;

    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${canvasHeight}px`;
    canvas.style.margin = `-${pad}px`;
    canvas.width = canvasWidth * dpr;
    canvas.height = canvasHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles = buildParticles(
        width,
        height,
        pad,
        scale,
        glyphs,
        colors.length,
    );
    let palette = colors;
    let pointer: { x: number; y: number } | null = null;
    let frameId = 0;
    let last = 0;
    let visible = true;

    const draw = () => {
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        ctx.font = font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const p of particles) {
            ctx.globalAlpha = p.a;
            ctx.fillStyle = palette[p.ci];
            ctx.fillText(p.ch, p.x, p.y);
        }
        ctx.globalAlpha = 1;
    };

    const step = (now: number) => {
        const dt = last ? Math.min(64, now - last) : 16;
        last = now;
        const k = 1 - Math.exp(-dt / EASE_MS);
        const rect = canvas.getBoundingClientRect();
        const mx = pointer ? pointer.x - rect.left : -1e4;
        const my = pointer ? pointer.y - rect.top : -1e4;
        for (const p of particles) {
            let tx = p.hx;
            let ty = p.hy;
            const dx = p.hx - mx;
            const dy = p.hy - my;
            const d = Math.hypot(dx, dy);
            if (d < radius) {
                const f = 1 - d / radius;
                const s = (push * f * f * (3 - 2 * f)) / (d || 1);
                tx += dx * s;
                ty += dy * s;
            }
            p.x += (tx - p.x) * k;
            p.y += (ty - p.y) * k;
            if (Math.random() < SWAP_CHANCE) p.ch = pick(glyphs);
        }
        draw();
        frameId = requestAnimationFrame(step);
    };

    const start = () => {
        if (frameId || !visible) return;
        last = 0;
        frameId = requestAnimationFrame(step);
    };

    const stop = () => {
        cancelAnimationFrame(frameId);
        frameId = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
        pointer = { x: e.clientX, y: e.clientY };
    };
    const onPointerLeave = () => {
        pointer = null;
    };

    const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
    });

    if (animate) {
        window.addEventListener("pointermove", onPointerMove, {
            passive: true,
        });
        document.addEventListener("pointerleave", onPointerLeave);
        observer.observe(canvas);
        start();
    } else {
        for (const p of particles) {
            p.x = p.hx;
            p.y = p.hy;
        }
        draw();
    }

    return {
        setColors(next: string[]) {
            palette = next;
            if (!animate) draw();
        },
        destroy() {
            stop();
            observer.disconnect();
            window.removeEventListener("pointermove", onPointerMove);
            document.removeEventListener("pointerleave", onPointerLeave);
        },
    };
}
