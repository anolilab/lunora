/** Park-Miller generator: a fixed seed makes any failure reproducible. */
export const seeded = (seed: number): (() => number) => {
    let state = seed;

    return () => {
        state = (state * 48_271) % 2_147_483_647;

        return state / 2_147_483_647;
    };
};

export const between = (random: () => number, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
