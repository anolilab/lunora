// The leaderboard workload: a 1,000-player league whose top ten changes on every write.
//
// Two pools of 500 players. Pool A is a steady ladder whose top member is promoted to first place. Pool B holds
// challengers: one is promoted to first place, then, on the next step of the cycle, dropped to a score below everyone
// else, which pulls the player who was eleventh back into tenth. Every write therefore changes the top ten, and each
// board is determined by the write count alone, so the harness can check every delivered board exactly.

export const PLAYERS = 1000;
export const TOP = 10;

const POOL = PLAYERS / 2;
const DEMOTED = -10000;

const mod = (n, m) => ((n % m) + m) % m;
const slotA = (t) => mod(t, POOL);
const slotB = (c) => POOL + mod(c, POOL);

export const playerId = (index) => `p${String(index).padStart(4, "0")}`;

/**
 * Scores before the first write. Pool A is a ladder from 0 down to -4990; pool B starts below everyone.
 * @returns {number[]} the starting score of every slot
 */
export const initialScores = () => {
    const scores = Array.from({ length: PLAYERS }).fill(DEMOTED);

    for (let t = -(POOL - 1); t <= 0; t++) {
        scores[slotA(t)] = 10 * t;
    }

    return scores;
};

/**
 * The write that produces version `v` (1-based). Versions cycle in threes: promote B, promote A, demote B.
 * @param {number} v the 1-based version
 * @returns {object} the write that produces that version
 */
export const writeForVersion = (v) => {
    const c = Math.ceil(v / 3);

    switch (v % 3) {
        case 1: {
            return { index: slotB(c), score: 10 * c - 5 };
        }
        case 2: {
            return { index: slotA(c), score: 10 * c };
        }
        default: {
            return { index: slotB(c), score: DEMOTED };
        }
    }
};

/**
 * The top ten for a score table, best first. Ties do not occur inside the top ten in this workload.
 * @param {number[]} scores the score table
 * @returns {Array<{ playerId: string, score: number }>} the top ten rows
 */
export const topRows = (scores) => {
    return scores
        .map((score, index) => ({ index, score }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, TOP)
        .map(({ index, score }) => ({ playerId: playerId(index), score }));
};

export const signature = (rows) => rows.map((row) => `${row.playerId}=${row.score}`).join(",");

/**
 * The expected board for every version from 0 to `maxVersion`, computed independently of the server.
 * @param {number} maxVersion the last version
 * @returns {Array<Array<{ playerId: string, score: number }>>} the board for every version from 0
 */
export const expectedBoards = (maxVersion) => {
    const scores = initialScores();
    const boards = [topRows(scores)];

    for (let v = 1; v <= maxVersion; v++) {
        const { index, score } = writeForVersion(v);

        scores[index] = score;
        boards.push(topRows(scores));
    }

    return boards;
};

/**
 * Maps each board signature to the versions that produce it.
 * @param {Array<Array<object>>} boards the boards
 * @returns {Map<string, number[]>} a map from board signature to the versions that produce it
 */
export const versionsBySignature = (boards) => {
    const map = new Map();

    boards.forEach((rows, version) => {
        const key = signature(rows);
        const list = map.get(key) ?? [];

        list.push(version);
        map.set(key, list);
    });

    return map;
};
