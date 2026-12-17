// A landscape built from strokes: layered mountains with hatched shadows, a hatched sun with rings and a reflection,
// two shores with trees and houses, a sailboat with rigging, water, clouds, birds and grass. Seeded, so every run draws
// the same picture. Coordinates are page pixels from the centre, on the scale the draw page uses.

/**
 * Seeded random numbers in [0, 1), so the picture is the same on every run.
 * @param {number} seed The seed the sequence starts from.
 * @returns {() => number} A function giving the next number in [0, 1).
 */
const mulberry32 = (seed) => {
    let state = seed;

    return () => {
        // The 32-bit wrap-around is the point of this generator.
        // eslint-disable-next-line unicorn/prefer-math-trunc -- the 32-bit wrap of `| 0` is the PRNG's state, not a truncation
        state = (state + 0x6d2b79f5) | 0;

        let t = Math.imul(state ^ (state >>> 15), 1 | state);

        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);

        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/**
 * The strokes of the landscape: who draws each, its colour and width, and the points the pen goes through.
 * @returns {{ who: string, color: string, width: number, points: number[][] }[]} The strokes, in drawing order.
 */
export const landscape = () => {
    const rand = mulberry32(7);
    const between = (a, b) => a + (b - a) * rand();
    const strokes = [];
    const add = (who, color, width, points) => strokes.push({ who, color, width, points });

    /**
     * Straight runs through the given points, six samples per run, so the pen moves smoothly.
     * @param {...number[]} pts The points the pen goes through, as [x, y] pairs.
     * @returns {number[][]} The sampled points, as [x, y] pairs.
     */
    const run = (...pts) => {
        const out = [];

        for (let i = 0; i < pts.length - 1; i++) {
            const [ax, ay] = pts[i];
            const [bx, by] = pts[i + 1];

            for (let s = 0; s < 6; s++) {
                out.push([ax + ((bx - ax) * s) / 6, ay + ((by - ay) * s) / 6]);
            }
        }

        out.push(pts.at(-1));

        return out;
    };

    /**
     * Midpoint displacement: each segment gets a midpoint pushed off the line, halving the push each round.
     * @param {number[][]} pts The points to displace, as [x, y] pairs.
     * @param {number} depth How many rounds of midpoint displacement to run.
     * @param {number} amp The largest push, in page pixels.
     * @returns {number[][]} The sampled points, as [x, y] pairs.
     */
    const jag = (pts, depth, amp) => {
        if (depth === 0) {
            return pts;
        }

        const out = [];

        for (let i = 0; i < pts.length - 1; i++) {
            const [ax, ay] = pts[i];
            const [bx, by] = pts[i + 1];

            out.push([ax, ay], [(ax + bx) / 2 + between(-amp, amp), (ay + by) / 2 + between(-amp, amp)]);
        }

        out.push(pts.at(-1));

        return jag(out, depth - 1, amp * 0.55);
    };

    const circle = (cx, cy, r, n = 56) =>
        Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);

    /**
     * Short strokes down and to the left from a ridge: the shadow side of a mountain.
     * @param {number[][]} ridge The points of the ridge, as [x, y] pairs.
     * @param {string} who The visitor who draws the strokes.
     * @param {string} color The stroke colour.
     * @param {number} width The stroke width.
     * @param {number} every The spacing between hatch strokes, in points of the ridge.
     * @param {number} length The length of each hatch stroke, in page pixels.
     */
    const hatch = (ridge, who, color, width, every, length) => {
        for (let i = 0; i < ridge.length; i += every) {
            const [x, y] = ridge[i];

            add(who, color, width, run([x, y + 2], [x - length * 0.45, y + length]));
        }
    };

    for (const [x0, x1, y, color, width] of [
        [-300, -120, -175, "purple", 7],
        [40, 200, -185, "purple", 6],
        [170, 320, -150, "blue", 9],
        [-160, 0, -205, "blue", 8],
    ]) {
        add("Dev", color, width, jag(run([x0, y], [x1, y]), 3, 5));
    }

    for (const [x, y] of [
        [-120, -120],
        [-100, -108],
        [-80, -124],
        [90, -130],
        [112, -120],
    ]) {
        add("Dev", "purple", 2, run([x - 7, y - 4], [x, y], [x + 7, y - 4]));
    }

    for (let i = 0; i < 14; i++) {
        const x = between(-330, 330);
        const y = between(-230, -150);

        add("Dev", "blue", 2, run([x - 3, y], [x + 3, y]));
        add("Dev", "blue", 2, run([x, y - 3], [x, y + 3]));
    }

    const farLeft = jag(
        [
            [-340, 40],
            [-260, -30],
            [-200, -95],
            [-130, -40],
            [-70, -85],
            [-20, 40],
        ],
        3,
        6,
    );
    add("Eli", "purple", 3, farLeft);
    const farRight = jag(
        [
            [40, 40],
            [110, -55],
            [165, -20],
            [230, -110],
            [300, -30],
            [340, 40],
        ],
        3,
        6,
    );
    add("Cal", "purple", 3, farRight);

    const leftRidge = jag(
        [
            [-340, 60],
            [-300, -40],
            [-250, -120],
            [-200, -70],
            [-150, -150],
            [-100, -90],
            [-60, -30],
            [-20, 60],
        ],
        4,
        6,
    );
    add("Bea", "blue", 8, leftRidge);
    hatch(leftRidge, "Bea", "purple", 2, 3, 40);

    const rightRidge = jag(
        [
            [40, 60],
            [90, -30],
            [140, -100],
            [190, -200],
            [230, -120],
            [280, -160],
            [320, -60],
            [340, 60],
        ],
        4,
        6,
    );
    add("Cal", "blue", 8, rightRidge);
    hatch(rightRidge.toReversed(), "Cal", "purple", 2, 3, 40);

    add("Eli", "orange", 6, circle(-10, -90, 60));
    add("Eli", "orange", 2, circle(-10, -90, 67, 70).slice(0, 52));
    add("Eli", "orange", 2, circle(-10, -90, 73, 70).slice(8, 60));
    for (let y = -146; y <= -34; y += 6) {
        const half = Math.sqrt(60 * 60 - (y + 90) * (y + 90));

        add("Eli", "orange", 3, run([-10 - half, y + between(-1, 1)], [-10 + half, y + between(-1, 1)]));
    }

    add("Gus", "green", 4, jag(run([-340, 62], [-30, 62]), 3, 3));
    add("Hal", "green", 4, jag(run([40, 62], [340, 62]), 3, 3));

    for (let x = -330; x < -40; x += between(10, 18)) {
        const h = between(24, 40);
        const width = between(6, 9);

        add("Gus", "green", 2, run([x, 62], [x, 62 - h * 0.35]));
        add("Gus", "green", 3, run([x - width, 62 - h * 0.25], [x, 62 - h], [x + width, 62 - h * 0.25]));
        add("Gus", "green", 2, run([x - width * 0.7, 62 - h * 0.5], [x, 62 - h * 1.2], [x + width * 0.7, 62 - h * 0.5]));
    }

    for (let x = 50; x < 340; x += between(10, 18)) {
        const h = between(24, 40);
        const width = between(6, 9);

        add("Hal", "green", 3, run([x - width, 62 - h * 0.25], [x, 62 - h], [x + width, 62 - h * 0.25]));
        add("Hal", "green", 2, run([x, 62], [x, 62 - h * 0.35]));
    }

    for (const x of [-150, -128, -106]) {
        add("Gus", "brown", 3, run([x, 60], [x, 46], [x + 14, 46], [x + 14, 60], [x, 60]));
        add("Gus", "brown", 3, run([x - 2, 46], [x + 7, 36], [x + 16, 46]));
    }

    for (let i = 0; i < 16; i++) {
        const x = between(-340, -30);
        const y = between(105, 150);

        add("Gus", "green", 2, run([x - 6, y], [x, y - 10], [x + 6, y]));
    }

    add("Ada", "brown", 5, run([-30, 100], [70, 100], [52, 122], [-12, 122], [-30, 100]));
    add("Ada", "brown", 3, run([20, 100], [20, -40]));
    add("Ada", "orange", 6, run([22, -35], [22, 96], [-30, 96], [22, -35]));
    for (let i = 1; i <= 6; i++) {
        const y = -35 + i * 20;

        add("Ada", "orange", 2, run([22, y], [22 - (y + 35) * 0.45, Math.min(96, y + 0.2)]));
    }
    add("Ada", "orange", 4, run([28, -20], [28, 96], [70, 96], [28, -20]));
    add("Ada", "red", 3, run([20, -40], [44, -32], [20, -26]));

    for (let i = 0; i < 110; i++) {
        const y = between(112, 232);
        const x = between(-340, 320);
        const length = between(18, 80) * (0.6 + (y - 112) / 200);
        const color = rand() < 0.7 ? "blue" : "purple";

        add("Flo", color, between(2, 4), run([x, y], [x + length, y + between(-1, 1)]));
    }

    for (let i = 0; i < 40; i++) {
        const y = between(115, 210);
        const x = -10 + between(-22, 22) * (1 + (y - 115) / 120);

        add("Eli", "orange", between(3, 5), run([x, y], [x + between(10, 40), y]));
    }

    for (let i = 0; i < 22; i++) {
        const y = between(128, 200);
        const x = 20 + between(-12, 12);

        add("Ada", "orange", 3, run([x, y], [x + between(12, 34), y]));
    }

    for (let i = 0; i < 18; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * between(230, 330);
        const y = between(160, 225);

        add("Hal", "green", 3, run([x - 6, y], [x - 2, y - 18]));
        add("Hal", "green", 3, run([x, y], [x + 2, y - 22]));
        add("Hal", "green", 3, run([x + 6, y], [x + 10, y - 16]));
    }

    return strokes;
};
