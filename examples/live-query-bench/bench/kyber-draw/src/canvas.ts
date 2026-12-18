/**
 * One canvas every visitor draws on. `server.ts` writes each stroke's events to Postgres, follows them with one
 * live query, and streams each commit to every page; this module turns those events into strokes and paints them,
 * and sends this page's own. Points are in CSS pixels from the canvas's centre, which every page puts at its own
 * centre, so a wide window shows more of the drawing than a phone. A stroke fades out over the last 15 s of its 60.
 * Other visitors' pens play back a little behind, on the clock their own pages sampled them by.
 */
import { COLOR_NAMES, EXTENT, LIFETIME_MS, MOVE_EVERY_MS, WIDTHS, isWidth, type ColorName, type DrawEventType, type EventData } from "./world.ts";

export * from "./world.ts";

const FADE_MS = 15_000;
/** A press sends no `drag_moved` until the pointer moves this many screen pixels, so a click stays a dot. */
const DRAG_AFTER_PX = 4;
/** The pointer goes out at most this often, about once a frame at 60 Hz, each position with the moment it was sampled. */
const CURSOR_EVERY_MS = 15;
const CURSOR_TTL_MS = 4500;
/**
 * Other visitors' pens play back a little behind, on a steady clock: each position comes with the moment its page
 * sampled it, so the bursts the network brings them in come out as the motion the hand made, their cursors and the
 * strokes they are drawing alike. Playback stays behind by twice as much as the positions lately needed to have
 * arrived in time, and gets there by running up to PACE faster or slower, never by stopping.
 */
const PACE = 0.12;
/** How far from its delay playback has to be to run PACE off real time; nearer, it runs nearer real time. */
const PACE_OFF_MS = 50;
/** The delay a pen starts at, before any of its positions has said how late they come. */
const DELAY_START_MS = 120;
/**
 * How many times over playback covers the lateness positions lately had, so a burst later than any lately still
 * arrives in time. Nobody watching one page can see the lag this adds, and everyone can see a pen that stops.
 */
const DELAY_SCALE = 2;
/** Kept over the delay positions lately needed. */
const DELAY_MARGIN_MS = 10;
/** How long a late arrival keeps the delay up. */
const DELAY_MEMORY_MS = 5000;
/** When playback gets this close to a pen's newest position, it slows to meet it, rather than stopping there. */
const EASE_MS = 40;
/** A gap between two positions this long is a pause: a moving pointer reports every frame. */
const PAUSE_MS = 100;
/** After a pause, the pen sets off this long before its first new position, about a frame. */
const SET_OFF_MS = 16;

/** The time as `Date.now()` gives it, to a fraction of a millisecond, so motion played from it moves evenly. */
function clock(): number {
    return performance.timeOrigin + performance.now();
}

/** A pointer event's time on the same clock, to a tenth of a millisecond. */
function sampled(stamp: number): number {
    return Math.round((performance.timeOrigin + stamp) * 10) / 10;
}
const MAX_LOG = 120;

/** Two stops per pen color, for each theme: a stroke runs from the first to the second. */
export const COLORS: Array<{ name: ColorName; label: string; dark: [string, string]; light: [string, string] }> = [
    { name: "ink", label: "Ink", dark: ["#d4d4d8", "#ffffff"], light: ["#18181b", "#52525b"] },
    { name: "brown", label: "Brown", dark: ["#a47148", "#d6a679"], light: ["#6b4226", "#8b5a3c"] },
    { name: "red", label: "Red", dark: ["#ef4444", "#fca5a5"], light: ["#dc2626", "#f87171"] },
    { name: "orange", label: "Orange", dark: ["#f97316", "#fdba74"], light: ["#ea580c", "#fb923c"] },
    { name: "green", label: "Green", dark: ["#22c55e", "#86efac"], light: ["#16a34a", "#4ade80"] },
    { name: "blue", label: "Blue", dark: ["#0ea5e9", "#7dd3fc"], light: ["#0284c7", "#38bdf8"] },
    { name: "purple", label: "Purple", dark: ["#9933ff", "#d8b4fe"], light: ["#6d28d9", "#a855f7"] },
];

export function swatchStops(name: ColorName, dark: boolean): [string, string] {
    const entry = COLORS.find((c) => c.name === name) ?? COLORS[0]!;
    return dark ? entry.dark : entry.light;
}

export interface LogRow {
    id: number;
    batchId: number;
    client?: string;
    type: DrawEventType;
    data: EventData;
    txid?: string;
    rttMs?: number;
}

export interface Status {
    state: "connecting" | "live" | "offline";
    pg?: string;
    kyber?: string;
    subscribers?: number;
}

/** Another visitor's cursor, in the canvas's CSS pixels, `size` across at their pen's width. */
export interface Peer {
    id: string;
    x: number;
    y: number;
    size: number;
    color: ColorName;
    drawing: boolean;
}

interface Point {
    x: number;
    y: number;
    /** When the drawing page sampled it, on that page's clock, if it said. */
    t?: number;
}

/** A position of another visitor's pen, as their page sampled it. */
interface Sample {
    x: number;
    y: number;
    t: number;
    /** Where the pen rested through a pause, timed to set off when it moved again. */
    rest?: boolean;
}

interface Stroke {
    color: ColorName;
    width: number;
    points: Point[];
    born: number;
    /** For a stroke another visitor is drawing live: who, so it plays on their pen's clock. */
    peer?: string;
    /** Whether its last point has arrived. */
    ended?: boolean;
}

/** Another visitor's pen: where it has been lately, and where playback has got. */
interface Track {
    /** Positions oldest first, on that page's clock, or on the server's until that page has timed one. */
    path: Sample[];
    timed: boolean;
    /** Each position lately: when it arrived on this page's clock, less when it was sampled on theirs. */
    trips: Array<[number, number]>;
    /** The quickest of those: the two clocks' difference, plus the quickest trip. */
    offset: number;
    /** Each position lately: when it arrived, and the time of the one two before it, which playback must not pass. */
    needs: Array<[number, number]>;
    /** How far behind playback must stay, on top of `offset`, for positions to arrive before it needs them. */
    delay: number;
    /** Where playback is, on that page's clock, and when this page put it there. */
    s?: number;
    at: number;
    x: number;
    y: number;
    color: ColorName;
    width: number;
    drawing: boolean;
    seen: number;
}

/**
 * The pen's position at `s`: a curve through its positions that keeps their speed and turns smoothly at each one,
 * so motion sampled once a frame plays as one motion. Still where the pen rested.
 */
function penAt(path: Sample[], s: number): { x: number; y: number } {
    let i = 0;
    while (i + 1 < path.length && path[i + 1]!.t <= s) i++;
    const a = path[i]!;
    const b = path[i + 1];
    if (!b || s <= a.t || (a.x === b.x && a.y === b.y)) return a;
    const h = b.t - a.t;
    const u = (s - a.t) / h;
    const p = path[i - 1];
    const n = path[i + 2];
    // Each end's velocity, from the positions on either side of it: cubic Hermite, as Catmull-Rom on uneven times.
    const va = p ? [(b.x - p.x) / (b.t - p.t), (b.y - p.y) / (b.t - p.t)] : [(b.x - a.x) / h, (b.y - a.y) / h];
    const vb = n ? [(n.x - a.x) / (n.t - a.t), (n.y - a.y) / (n.t - a.t)] : [(b.x - a.x) / h, (b.y - a.y) / h];
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = (u3 - 2 * u2 + u) * h;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = (u3 - u2) * h;
    return { x: h00 * a.x + h10 * va[0]! + h01 * b.x + h11 * vb[0]!, y: h00 * a.y + h10 * va[1]! + h01 * b.y + h11 * vb[1]! };
}

interface Pen {
    color: ColorName;
    width: number;
    stroke?: Stroke;
}

/** A stored event as the server sends it: `at` is when it was written, on the server's clock, `t` when its page sampled it. */
interface Row {
    id: number;
    type: DrawEventType;
    data: EventData;
    at: number;
    t?: number;
    client: string | null;
}

interface Frame {
    kind: "status" | "batch" | "cursors";
    now?: number;
    pg?: string;
    kyber?: string;
    subscribers?: number;
    txid?: string;
    /** When each visitor in a batch sent it, for their own round trip. */
    sent?: Record<string, number>;
    events?: Row[];
    /**
     * `[id, x, y, color, width, drawing, at, t, trail]`: `at` when the server got that position, `t` when its page
     * sampled it, and `trail` every position since the last frame, as `[x, y, dt]`, `dt` milliseconds after `t`
     */
    cursors?: Array<[string, number, number, ColorName, number, 0 | 1, number?, (number | null)?, Array<[number, number, number]>?]>;
}

const RECONNECT_MS = 1500;
const HIDDEN_GRACE_MS = 30_000;
/**
 * A page sends what it has about once a frame, on a WebSocket, so its positions reach the server as steadily as they
 * were sampled. Without one, it posts them, a request at a time, at most this often.
 */
const SOCKET_EVERY_MS = 16;
const SEND_EVERY_MS = 50;

function alphaAt(stroke: Stroke, now: number): number {
    const left = LIFETIME_MS - (now - stroke.born);
    return left >= FADE_MS ? 1 : Math.max(0, left / FADE_MS) ** 1.4;
}

/** Points closer than this to the last one kept are dropped, so a pointer's every sample draws as smoothly as a peer's. */
const MIN_STEP = 4;
/** How much colour a stroke's wash lays down, the same all along it: only another stroke over it glazes it darker. */
const WASH = 0.34;
/** How much more collects at its rim, as pigment does where a wash dries. */
const RIM = 0.75;

/** Rounds off a stroke's corners, keeping its ends: two passes of Chaikin's cutting over points at least `MIN_STEP` apart. */
function smooth(points: Point[]): Point[] {
    let out: Point[] = [];
    for (const p of points) {
        const last = out[out.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= MIN_STEP) out.push(p);
    }
    const end = points[points.length - 1];
    if (end && out[out.length - 1] !== end) {
        if (out.length > 1) out[out.length - 1] = end;
        else out.push(end);
    }
    for (let pass = 0; pass < 2 && out.length > 2; pass++) {
        const next: Point[] = [out[0]!];
        for (let i = 0; i < out.length - 1; i++) {
            const a = out[i]!;
            const b = out[i + 1]!;
            const at = (k: number): Point => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
            next.push(at(0.25), at(0.75));
        }
        next.push(out[out.length - 1]!);
        out = next;
    }
    return out;
}

type Layers = [CanvasRenderingContext2D, CanvasRenderingContext2D];

/** Where a stroke is shaped when it has no layers of its own: its wash, and its rim. */
let spare: Layers | undefined;

/** How many of the page's own size in pixels the layers strokes keep may take, together. */
const KEPT_PAGES = 6;

/**
 * Strokes already shaped, with the layers each was shaped on, so a frame only lays them on the page again: a stroke's
 * shape never changes as it ages, only its alpha. A stroke not painted in a frame is forgotten after it.
 */
interface Shaped {
    strokes: Map<Stroke, { key: string; layers: Layers; x: number; y: number; frame: number }>;
    pixels: number;
    frame: number;
}

function forgetUnpainted(shaped: Shaped) {
    for (const [stroke, kept] of shaped.strokes) {
        if (kept.frame === shaped.frame) continue;
        shaped.pixels -= kept.layers[0].canvas.width * kept.layers[0].canvas.height * 2;
        shaped.strokes.delete(stroke);
    }
    shaped.frame++;
}

function layersOf(ctx: CanvasRenderingContext2D): Layers {
    return [0, 1].map(() => ctx.canvas.ownerDocument.createElement("canvas").getContext("2d")!) as Layers;
}

/**
 * A stroke as a smooth round watercolour wash: a round-capped, round-joined curve painted into one shape, then laid on
 * the page as an even wash with pigment pooled along its rim (the shape minus a blur of itself, so the rim follows
 * every curve and self-crossing strokes keep one tone inside with no holes). Both are multiplied onto the page, so only
 * strokes that cross each other glaze darker. As it ages it dries paler; `alphaAt` then fades it.
 */
function paintStroke(ctx: CanvasRenderingContext2D, shaped: Shaped, stroke: Stroke, points: Point[], dark: boolean, age: number, alpha: number) {
    const dry = Math.min(1, Math.max(0, (age - 2000) / 38_000));
    const tone = (1 - 0.4 * dry) * alpha;
    const t = ctx.getTransform();
    const { width, height } = ctx.canvas;
    const last = points[points.length - 1]!;
    const key = `${points.length} ${last.x} ${last.y} ${dark} ${t.a} ${t.e} ${t.f} ${width} ${height}`;
    let kept = shaped.strokes.get(stroke);
    if (kept?.key === key) {
        kept.frame = shaped.frame;
        lay(ctx, kept.layers, kept.x, kept.y, dark, tone);
        return;
    }

    const [color] = swatchStops(stroke.color, dark);
    const strokeW = Math.max(stroke.width, 6);
    const half = strokeW / 2;
    const pts = smooth(points);
    const isDot = pts.length === 1 || (pts.length === 2 && Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y) < MIN_STEP);

    // The stroke's box on the page, in device pixels, with room for the rim's blur: the transform only scales and moves.
    const soften = Math.max(1.5, half * 0.5);
    const reach = half + 2 + soften * 2;
    let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
    for (const p of pts) {
        x0 = Math.min(x0, p.x - reach);
        y0 = Math.min(y0, p.y - reach);
        x1 = Math.max(x1, p.x + reach);
        y1 = Math.max(y1, p.y + reach);
    }
    const bx = Math.max(0, Math.floor(t.a * x0 + t.e));
    const by = Math.max(0, Math.floor(t.d * y0 + t.f));
    const bw = Math.min(width, Math.ceil(t.a * x1 + t.e)) - bx;
    const bh = Math.min(height, Math.ceil(t.d * y1 + t.f)) - by;
    if (bw <= 0 || bh <= 0) return;

    // The stroke's own layers, while the canvas keeps fewer than `KEPT_PAGES` of itself; else the spare pair, shaped every frame.
    let layers: Layers;
    if (kept) {
        shaped.pixels += (bw * bh - kept.layers[0].canvas.width * kept.layers[0].canvas.height) * 2;
        layers = kept.layers;
    } else if (shaped.pixels + bw * bh * 2 <= KEPT_PAGES * width * height) {
        shaped.pixels += bw * bh * 2;
        layers = layersOf(ctx);
        kept = { key, layers, x: bx, y: by, frame: shaped.frame };
        shaped.strokes.set(stroke, kept);
    } else layers = spare ??= layersOf(ctx);
    if (kept) Object.assign(kept, { key, x: bx, y: by, frame: shaped.frame });

    // Sized to the stroke's box, not the page: a filter works over the whole canvas it reads.
    const [wash, rim] = layers;
    for (const l of layers) {
        if (l.canvas.width !== bw || l.canvas.height !== bh) {
            l.canvas.width = bw;
            l.canvas.height = bh;
        } else {
            l.setTransform(1, 0, 0, 1, 0, 0);
            l.clearRect(0, 0, bw, bh);
        }
    }
    wash.setTransform(t.a, 0, 0, t.d, t.e - bx, t.f - by);
    if (isDot) {
        const p = pts[0]!;
        wash.fillStyle = color;
        wash.beginPath();
        wash.arc(p.x, p.y, half, 0, Math.PI * 2);
        wash.fill();
    } else {
        wash.strokeStyle = color;
        wash.lineWidth = strokeW;
        wash.lineCap = "round";
        wash.lineJoin = "round";
        wash.beginPath();
        wash.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) wash.lineTo(pts[i]!.x, pts[i]!.y);
        wash.stroke();
    }
    // The rim: the wash, less a blur of itself, which takes away all but a band along the edge.
    rim.drawImage(wash.canvas, 0, 0);
    rim.globalCompositeOperation = "destination-out";
    rim.filter = `blur(${soften * t.a}px)`;
    rim.drawImage(wash.canvas, 0, 0);
    rim.globalCompositeOperation = "source-over";
    rim.filter = "none";
    lay(ctx, layers, bx, by, dark, tone);
}

/** A stroke's wash and rim, multiplied onto the page at `tone`. */
function lay(ctx: CanvasRenderingContext2D, [wash, rim]: Layers, x: number, y: number, dark: boolean, tone: number) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = dark ? "screen" : "multiply";
    ctx.globalAlpha = WASH * tone;
    ctx.drawImage(wash.canvas, x, y);
    ctx.globalAlpha = RIM * tone;
    ctx.drawImage(rim.canvas, x, y);
    ctx.restore();
}

/**
 * The part of another visitor's stroke their pen has drawn by `pen.s`, on their page's clock: the points sampled by
 * then, and the pen itself as its tip, so the ink ends under the cursor. Undefined before the stroke has begun.
 */
function played(stroke: Stroke, pen: Track): Point[] | undefined {
    const pts = stroke.points;
    const s = pen.s!;
    if (s < pts[0]!.t!) return undefined;
    let n = 0;
    while (n < pts.length && (pts[n]!.t ?? -Infinity) <= s) n++;
    if (n === pts.length) {
        if (stroke.ended || !pen.drawing) return pts;
        return [...pts, { x: pen.x, y: pen.y }];
    }
    return [...pts.slice(0, n), { x: pen.x, y: pen.y }];
}

/** Every visitor's strokes, built from their events in order. */
class Scene {
    strokes: Stroke[] = [];
    pens = new Map<string, Pen>();

    /** Applies one event, sampled at `t` on its page's clock, and returns the stroke it started, if it started one. */
    apply(client: string, type: string, d: EventData, born: number, t?: number): Stroke | undefined {
        if (type === "canvas_cleared") {
            this.strokes = [];
            for (const pen of this.pens.values()) pen.stroke = undefined;
            return;
        }
        const pen = this.pens.get(client) ?? { color: "purple", width: 8 };
        this.pens.set(client, pen);
        const x = Number(d.x);
        const y = Number(d.y);
        if ((COLOR_NAMES as readonly string[]).includes(d.color as string)) pen.color = d.color as ColorName;
        if (isWidth(d.width)) pen.width = d.width;
        if (type === "clicked" || type === "drag_started") {
            if (pen.stroke) pen.stroke.ended = true;
            const stroke: Stroke = { color: pen.color, width: pen.width, points: [{ x, y, t }], born, ended: type === "clicked" };
            this.strokes.push(stroke);
            pen.stroke = type === "drag_started" ? stroke : undefined;
            return stroke;
        } else if ((type === "drag_moved" || type === "drag_ended") && pen.stroke) {
            const last = pen.stroke.points[pen.stroke.points.length - 1]!;
            if (x !== last.x || y !== last.y) pen.stroke.points.push({ x, y, t });
            if (type === "drag_ended") {
                pen.stroke.ended = true;
                pen.stroke = undefined;
            }
        }
    }

    /** Drops faded strokes, and says whether any is fading, so the page keeps repainting. */
    prune(now: number): boolean {
        this.strokes = this.strokes.filter((s) => now - s.born < LIFETIME_MS);
        return this.strokes.some((s) => now - s.born > LIFETIME_MS - FADE_MS);
    }
}

export interface SharedCanvasOptions {
    /** The server's API, such as `https://draw.kybersql.com/api/demo`. */
    api: string;
    dark?: boolean;
    /** Called after anything `state` reports has changed. */
    onChange?: () => void;
}

/** The shared canvas on one `<canvas>`: its strokes, its connection to the server, and this visitor's pen. */
export class SharedCanvas {
    status: Status = { state: "connecting" };
    /** Whether the strokes already on the canvas have arrived and been painted. */
    loaded = false;
    log: LogRow[] = [];
    color: ColorName = COLOR_NAMES[Math.floor(Math.random() * COLOR_NAMES.length)]!;
    width: number = WIDTHS[Math.floor(Math.random() * WIDTHS.length)]!;
    empty = true;
    #announced = false;

    #canvas: HTMLCanvasElement;
    #opts: SharedCanvasOptions;
    #dark: boolean;
    #scene = new Scene();
    #shaped: Shaped = { strokes: new Map(), pixels: 0, frame: 0 };
    #clientId = `c_${Math.random().toString(36).slice(2, 10)}`;
    #view = { ox: 0, oy: 0 };
    #pen = {
        over: false,
        screen: { x: 0, y: 0 },
        world: { x: 0, y: 0 },
        drawing: null as "pointer" | "key" | null,
        dragging: false,
        down: { x: 0, y: 0 },
        downScreen: { x: 0, y: 0 },
        lastPoint: 0,
        /** The pointer's last time, and where it was when it pressed, each as `sampled` gives it. */
        t: 0,
        downT: 0,
        stamp: 0,
        lastCursor: 0,
        /** The newest position no `cursor_moved` has carried yet, and the timer that sends it if the pointer stops. */
        unsent: null as { x: number; y: number; t: number; stamp: number } | null,
        cursorTimer: 0,
    };
    #peers = new Map<string, Track>();
    /** The frame time peers were last played to. */
    #played = 0;
    #peerListeners = new Set<() => void>();
    #peerFrame = 0;
    /** How far ahead this page's clock runs of the server's, from the quickest frames lately: their delay is least. */
    #skews: number[] = [];
    #skew = 0;
    #out = { queue: [] as Array<{ type: string; data: EventData }>, sending: false, last: 0, timer: 0 };
    #socket?: WebSocket;
    #socketRetry = 0;
    #frame = 0;
    #events?: EventSource;
    #lastId = 0;
    #batchSeq = 0;
    #session?: AbortController;
    #retry = 0;
    #cleanup: Array<() => void> = [];

    constructor(canvas: HTMLCanvasElement, opts: SharedCanvasOptions) {
        this.#canvas = canvas;
        this.#opts = opts;
        this.#dark = opts.dark ?? false;

        const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
            canvas.addEventListener(type, fn);
            this.#cleanup.push(() => canvas.removeEventListener(type, fn));
        };
        on("pointerdown", (e) => {
            // the main button alone draws, once the strokes already there have arrived
            if (e.button !== 0 || this.#pen.drawing || !this.loaded) return;
            try {
                canvas.setPointerCapture(e.pointerId);
            } catch {
                // synthetic or non-captured pointer events still draw normally
            }
            this.#moveTo(this.#at(e), e.timeStamp);
            this.#begin("pointer");
        });
        // Every sample the pointer reported since the last frame, so this page's own stroke follows the hand exactly.
        on("pointermove", (e) => {
            this.#pen.over = true;
            for (const s of e.getCoalescedEvents?.() ?? [e]) this.#moveTo(this.#at(s), s.timeStamp);
        });
        on("pointerup", (e) => {
            if (this.#pen.drawing !== "pointer") return;
            this.#moveTo(this.#at(e), e.timeStamp);
            this.#end();
        });
        on("pointercancel", () => {
            if (this.#pen.drawing === "pointer") this.#end();
        });
        on("pointerenter", () => {
            this.#pen.over = true;
        });
        // The canvas sees no move outside it, so leaving it ends a stroke a key started.
        on("pointerleave", () => {
            this.#pen.over = false;
            if (this.#pen.drawing === "key") this.#end();
        });

        const resize = new ResizeObserver(() => this.#repaint());
        resize.observe(canvas);
        // A stroke starts fading 45 s in with nothing new to paint, and a cursor goes quiet: check once a second.
        const tick = setInterval(() => {
            this.#repaint();
            const stale = Date.now() - CURSOR_TTL_MS;
            let gone = false;
            for (const [id, p] of this.#peers) if (p.seen < stale) gone = this.#peers.delete(id);
            if (gone) this.#changed();
        }, 1000);
        this.#cleanup.push(
            () => resize.disconnect(),
            () => clearInterval(tick),
            () => cancelAnimationFrame(this.#frame),
            () => cancelAnimationFrame(this.#peerFrame),
        );

        // A visible window can be watching without focus. Keep both connections through short tab switches.
        let pause = 0;
        const visibility = () => {
            clearTimeout(pause);
            if (document.hidden) {
                this.#end();
                if (this.#session) {
                    pause = window.setTimeout(() => {
                        this.#disconnect();
                        this.#changed();
                    }, HIDDEN_GRACE_MS);
                }
            } else if (!this.#session) {
                this.#resume();
            }
        };
        document.addEventListener("visibilitychange", visibility);
        this.#cleanup.push(() => {
            document.removeEventListener("visibilitychange", visibility);
            clearTimeout(pause);
        });
        visibility();
    }

    #resume() {
        this.#session = new AbortController();
        void this.#connect();
        this.#openSocket();
    }

    #disconnect() {
        this.#session?.abort();
        this.#session = undefined;
        clearTimeout(this.#retry);
        clearTimeout(this.#socketRetry);
        this.#socket?.close();
        this.#socket = undefined;
        this.#events?.close();
        this.#events = undefined;
        this.#peers.clear();
        this.#announced = false;
        this.loaded = false;
        this.status = { state: "connecting" };
    }

    /** The WebSocket this page sends on, opened again a while after it closes; posts carry what it can't meanwhile. */
    #openSocket() {
        if (!this.#session) return;
        const url = new URL(`${this.#opts.api}/events`, location.href);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        const socket = (this.#socket = new WebSocket(url));
        socket.onopen = () => void this.#flush();
        socket.onclose = () => {
            if (this.#socket !== socket) return;
            this.#socket = undefined;
            this.#socketRetry = window.setTimeout(() => this.#openSocket(), RECONNECT_MS);
        };
    }

    /** Fetches the last 60 s, paints it, then streams every commit after the last event it held. */
    async #connect() {
        const signal = this.#session?.signal;
        if (!signal) return;
        try {
            const res = await fetch(`${this.#opts.api}/replay`, { signal });
            if (!res.ok) throw new Error(String(res.status));
            const doc = (await res.json()) as { now: number; lastId: number; events: Row[] };
            if (signal.aborted) return;
            const offset = Date.now() - doc.now;
            this.#scene = new Scene();
            for (const r of doc.events) this.#scene.apply(r.client ?? "peer", r.type, r.data, r.at + offset);
            this.#lastId = doc.lastId;
        } catch {
            if (!signal.aborted) this.#reconnect();
            return;
        }
        this.#paint();
        this.loaded = true;
        this.#changed();
        this.#stream();
    }

    #stream() {
        if (!this.#session) return;
        const es = new EventSource(`${this.#opts.api}/stream?since=${this.#lastId}`);
        this.#events = es;
        es.onmessage = (msg) => {
            if (this.#events === es) this.#receive(msg.data);
        };
        // The server's own buffer catches a stream up from the last event this page saw, so it reopens from there.
        es.onerror = () => {
            if (this.#events !== es) return;
            es.close();
            this.#events = undefined;
            this.status = { state: "offline" };
            this.#changed();
            this.#reconnect();
        };
    }

    #reconnect() {
        if (!this.#session) return;
        clearTimeout(this.#retry);
        this.#retry = window.setTimeout(() => (this.loaded ? this.#stream() : void this.#connect()), RECONNECT_MS);
    }

    /** Other visitors' cursors, where playback has got to. */
    get peers(): Peer[] {
        const v = this.#view;
        return [...this.#peers].map(([id, p]) => ({ id, x: v.ox + p.x, y: v.oy + p.y, size: p.width, color: p.color, drawing: p.drawing }));
    }

    /** Calls `fn` on every frame other visitors' cursors move, which is more often than `onChange`. */
    onPeers(fn: () => void): () => void {
        this.#peerListeners.add(fn);
        return () => this.#peerListeners.delete(fn);
    }

    /** The server's clock, now. */
    #serverNow() {
        return clock() - this.#skew;
    }

    #animatePeers(frame: number) {
        this.#peerFrame = 0;
        const moving = this.#play(performance.timeOrigin + frame);
        for (const fn of this.#peerListeners) fn();
        if (moving) this.#peerFrame = requestAnimationFrame((f) => this.#animatePeers(f));
    }

    /** Takes positions of another visitor's pen, each `[x, y, t]` with `t` on their page's clock, as they arrive. */
    #arrive(p: Track, samples: Array<[number, number, number]>) {
        const arrived = clock();
        for (const [x, y, t] of samples) {
            const last = p.path[p.path.length - 1];
            if (last && t <= last.t) continue;
            if (last && t - last.t >= PAUSE_MS) p.path.push({ x: last.x, y: last.y, t: t - SET_OFF_MS, rest: true });
            p.path.push({ x, y, t });
            p.trips.push([arrived, arrived - t]);
            // Playback between the two positions before this one needs this one, for the turn it takes at the second.
            const n = p.path.length;
            const before = p.path[n - 2]?.rest ? p.path[n - 2] : p.path[n - 3];
            if (before) p.needs.push([arrived, arrived - before.t]);
        }
        const old = arrived - DELAY_MEMORY_MS;
        while (p.trips.length > 1 && p.trips[0]![0] < old) p.trips.shift();
        while (p.needs.length > 1 && p.needs[0]![0] < old) p.needs.shift();
        p.offset = Math.min(...p.trips.map(([, d]) => d));
        p.delay = p.needs.length ? (Math.max(...p.needs.map(([, d]) => d)) - p.offset) * DELAY_SCALE + DELAY_MARGIN_MS : DELAY_START_MS;
    }

    /**
     * Moves every other visitor's pen to where it was `delay` behind `now`, at a pace within PACE of real time, and
     * says whether any still has positions ahead of it. Idempotent within a frame, so cursors and ink agree.
     */
    #play(now: number): boolean {
        let moving = false;
        if (now === this.#played) {
            for (const p of this.#peers.values()) if (p.s! < p.path[p.path.length - 1]!.t) moving = true;
            return moving;
        }
        this.#played = now;
        for (const p of this.#peers.values()) {
            const target = now - p.offset - p.delay;
            const path = p.path;
            const newest = path[path.length - 1]!.t;
            // The first frame, or the first in a while: a hidden page paints nothing.
            if (p.s === undefined || now - p.at > 250) p.s = target;
            else {
                const step = (now - p.at) * (1 + PACE * Math.max(-1, Math.min(1, (target - p.s) / PACE_OFF_MS)));
                p.s += step * Math.min(1, Math.max(0, newest - p.s) / EASE_MS);
            }
            p.at = now;
            let i = 0;
            while (i + 1 < path.length && path[i + 1]!.t <= p.s) i++;
            // A pen at rest has nothing to show until it moves, so playback can skip ahead to that, or to where it should be.
            const next = path[i + 1];
            if (next?.rest) p.s = Math.max(p.s, Math.min(target, next.t));
            // Never past the newest position: the pen waits there for the next.
            p.s = Math.min(p.s, newest);
            while (path.length > 3 && path[2]!.t <= p.s) path.shift();
            const at = penAt(path, p.s);
            p.x = at.x;
            p.y = at.y;
            if (p.s < path[path.length - 1]!.t) moving = true;
        }
        return moving;
    }

    setDark(dark: boolean) {
        this.#dark = dark;
        this.#repaint();
    }

    pickColor(next: ColorName) {
        if (this.color === next) return;
        this.color = next;
        this.#emit("color_changed", { color: next });
    }

    pickWidth(next: number) {
        if (!isWidth(next) || this.width === next) return;
        this.width = next;
        this.#emit("width_changed", { width: next });
    }

    /** Starts a stroke at the pointer, for a key held down, if the pointer is over the canvas and nothing is drawing. */
    press() {
        if (this.#pen.over && !this.#pen.drawing && this.loaded) this.#begin("key");
    }

    release() {
        if (this.#pen.drawing === "key") this.#end();
    }

    destroy() {
        this.#disconnect();
        clearTimeout(this.#out.timer);
        clearTimeout(this.#pen.cursorTimer);
        for (const fn of this.#cleanup) fn();
    }

    #changed() {
        this.#opts.onChange?.();
    }

    #receive(text: string) {
        let f: Frame;
        try {
            f = JSON.parse(text) as Frame;
        } catch {
            return;
        }
        // The server's clock, for how old each row already is.
        const offset = typeof f.now === "number" ? clock() - f.now : 0;
        if (typeof f.now === "number") {
            this.#skews.push(offset);
            if (this.#skews.length > 40) this.#skews.shift();
            this.#skew = Math.min(...this.#skews);
        }
        if (f.kind === "status") {
            this.status = { state: "live", pg: f.pg, kyber: f.kyber, subscribers: f.subscribers };
        } else if (f.kind === "batch" && f.events) {
            const sentAt = f.sent?.[this.#clientId];
            const batchId = ++this.#batchSeq;
            for (const r of f.events) {
                if (r.id <= this.#lastId) continue;
                this.#lastId = r.id;
                const mine = r.client === this.#clientId;
                const rttMs = mine && sentAt !== undefined ? Math.max(1, Math.round(Date.now() - sentAt)) : Math.max(1, Math.round(this.#serverNow() - r.at));
                this.log.push({
                    id: r.id,
                    batchId,
                    client: r.client ?? undefined,
                    type: r.type,
                    data: r.data,
                    txid: f.txid,
                    rttMs,
                });
                // This page drew its own strokes as it sent them; another visitor's plays on their pen's clock, if it says.
                if (mine && r.type !== "canvas_cleared") continue;
                const started = this.#scene.apply(r.client ?? "peer", r.type, r.data, r.at + offset, r.t);
                if (started && r.client && r.t !== undefined) started.peer = r.client;
            }
            if (this.log.length > MAX_LOG) this.log = this.log.slice(-MAX_LOG);
            this.#repaint();
        } else if (f.kind === "cursors" && f.cursors) {
            const seen = Date.now();
            for (const [id, x, y, color, width, drawing, got, t, trail] of f.cursors) {
                if (id === this.#clientId) continue;
                const peer: Track = this.#peers.get(id) ?? {
                    path: [],
                    timed: false,
                    trips: [],
                    offset: 0,
                    needs: [],
                    delay: DELAY_START_MS,
                    at: 0,
                    x,
                    y,
                    color,
                    width,
                    drawing: false,
                    seen,
                };
                Object.assign(peer, { color, width, drawing: drawing === 1, seen });
                // Each position at the time its page sampled it; until its page has timed one, when the server wrote it. The
                // two clocks can't be ordered against each other, so the first timed position starts the pen's path afresh.
                if (typeof t === "number") {
                    if (!peer.timed) Object.assign(peer, { path: [], timed: true, trips: [], needs: [], s: undefined });
                    this.#arrive(peer, trail?.length ? trail.map(([px, py, dt]) => [px, py, t + dt]) : [[x, y, t]]);
                } else if (!peer.timed) this.#arrive(peer, [[x, y, got ?? f.now ?? this.#serverNow()]]);
                if (peer.path.length > 0) this.#peers.set(id, peer);
            }
            if (!this.#peerFrame) this.#peerFrame = requestAnimationFrame((frame) => this.#animatePeers(frame));
        }
        this.#changed();
    }

    #repaint() {
        if (!this.#frame) this.#frame = requestAnimationFrame((frame) => this.#paint(frame));
    }

    #paint(frame?: number) {
        this.#frame = 0;
        const canvas = this.#canvas;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        this.#view = { ox: rect.width / 2, oy: rect.height / 2 };
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.setTransform(dpr, 0, 0, dpr, dpr * this.#view.ox, dpr * this.#view.oy);
        const now = Date.now();
        const fading = this.#scene.prune(now);
        // Other visitors' pens to this frame, the same frame their cursors are drawn at.
        this.#play(frame === undefined ? clock() : performance.timeOrigin + frame);
        let playing = false;
        for (const s of this.#scene.strokes) {
            const pen = s.peer === undefined ? undefined : this.#peers.get(s.peer);
            const shown = pen?.s === undefined ? s.points : played(s, pen);
            if (shown === undefined) {
                playing = true;
                continue;
            }
            if (shown !== s.points) playing = true;
            else if (s.ended) s.peer = undefined;
            paintStroke(ctx, this.#shaped, s, shown, this.#dark, now - s.born, alphaAt(s, now));
        }
        forgetUnpainted(this.#shaped);
        ctx.globalAlpha = 1;
        const empty = this.#scene.strokes.length === 0;
        if (empty !== this.empty) {
            this.empty = empty;
            this.#changed();
        }
        if (fading || playing) this.#frame = requestAnimationFrame((frame) => this.#paint(frame));
    }

    async #flush() {
        const o = this.#out;
        if (o.sending || o.queue.length === 0 || o.timer) return;
        const socket = this.#socket?.readyState === WebSocket.OPEN ? this.#socket : undefined;
        const wait = o.last + (socket ? SOCKET_EVERY_MS : SEND_EVERY_MS) - Date.now();
        if (wait > 0) {
            o.timer = window.setTimeout(() => {
                o.timer = 0;
                void this.#flush();
            }, wait);
            return;
        }
        o.last = Date.now();
        const body = JSON.stringify({ events: o.queue, sentAt: Date.now(), clientId: this.#clientId });
        o.queue = [];
        if (socket) return socket.send(body);
        o.sending = true;
        try {
            await fetch(`${this.#opts.api}/events`, { method: "POST", headers: { "content-type": "application/json" }, body });
        } catch {
            // the stream's status says the server is gone
        }
        o.sending = false;
        void this.#flush();
    }

    #send(type: string, data: EventData) {
        if (!this.#announced && type !== "color_changed" && type !== "width_changed") {
            this.#announced = true;
            if (this.color !== "purple") this.#out.queue.push({ type: "color_changed", data: { color: this.color } });
            if (this.width !== 8) this.#out.queue.push({ type: "width_changed", data: { width: this.width } });
        }
        this.#out.queue.push({ type, data });
        void this.#flush();
    }

    /** Draws an event of this page's own at once, and sends it. */
    #emit(type: DrawEventType, data: EventData) {
        this.#scene.apply(this.#clientId, type, data, Date.now(), typeof data.t === "number" ? data.t : undefined);
        this.#repaint();
        this.#send(type, data);
        this.#changed();
    }

    #at(e: PointerEvent) {
        const r = this.#canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    #moveTo(screen: { x: number; y: number }, stamp: number) {
        const p = this.#pen;
        const v = this.#view;
        const clamp = (n: number) => Math.round(Math.min(EXTENT, Math.max(-EXTENT, n)));
        p.screen = screen;
        p.world = { x: clamp(screen.x - v.ox), y: clamp(screen.y - v.oy) };
        p.stamp = stamp;
        p.t = sampled(stamp);
        if (p.drawing && !p.dragging && Math.hypot(screen.x - p.downScreen.x, screen.y - p.downScreen.y) >= DRAG_AFTER_PX) {
            p.dragging = true;
            p.lastPoint = stamp;
        } else if (p.dragging && stamp - p.lastPoint >= MOVE_EVERY_MS) {
            // On a fixed grid, so a stroke keeps about MOVE_EVERY_MS of the hand's motion per point.
            p.lastPoint = Math.max(p.lastPoint + MOVE_EVERY_MS, stamp - MOVE_EVERY_MS);
            this.#emit("drag_moved", { ...p.world, t: p.t });
        } else if (p.dragging) {
            // Drawn here at once and sent at the next MOVE_EVERY_MS, so other pages get 30 points a second.
            const own = this.#scene.pens.get(this.#clientId)?.stroke;
            const last = own?.points[own.points.length - 1];
            if (own && (last?.x !== p.world.x || last?.y !== p.world.y)) own.points.push({ ...p.world, t: p.t });
            this.#repaint();
        }
        p.unsent = { ...p.world, t: p.t, stamp };
        if (stamp - p.lastCursor >= CURSOR_EVERY_MS) this.#sendCursor();
        else p.cursorTimer ||= window.setTimeout(() => this.#sendCursor(), CURSOR_EVERY_MS);
    }

    /** The pointer's newest position, so the last one before it stops goes out too. */
    #sendCursor() {
        const p = this.#pen;
        clearTimeout(p.cursorTimer);
        p.cursorTimer = 0;
        if (!p.unsent) return;
        const { stamp, ...at } = p.unsent;
        p.unsent = null;
        p.lastCursor = stamp;
        this.#send("cursor_moved", at);
    }

    /** A press starts a stroke at once, so every page and live query sees the pen go down. */
    #begin(by: "pointer" | "key") {
        const p = this.#pen;
        Object.assign(p, { drawing: by, dragging: false, down: { ...p.world }, downScreen: { ...p.screen }, downT: p.t });
        this.#emit("drag_started", { ...p.down, color: this.color, width: this.width, t: p.downT });
    }

    /** A press that moved DRAG_AFTER_PX ends where the pointer is; one that didn't, where it went down, as a dot. */
    #end() {
        const p = this.#pen;
        if (!p.drawing) return;
        this.#emit("drag_ended", p.dragging ? { ...p.world, t: p.t } : { ...p.down, t: p.downT });
        Object.assign(p, { drawing: null, dragging: false });
    }
}
