// The points one `cursors.flush` move carries, shared by the draw adapter, the scene and the viewer.
//
// A move holds at most MOVE_POINTS points, and it ends at the first point where the pen lifts. The server finishes a
// stroke when a move's `down` is false, so a move that held two stroke ends would merge them, and one that held more
// than MOVE_POINTS would be refused whole.

/** Points one move may carry. The server refuses a move with more. */
export const MOVE_POINTS = 64;

/**
 * How many of `pending` the next move takes, and the pen's state after them. `pending` holds `{ x, y, down }` in
 * order, `down` being the pen's state after that point. The points are not removed here: a caller drops them only once
 * the write has committed, so a failed write can be sent again.
 * @param {Array<{ x: number, y: number, down: boolean }>} pending the pen's points not yet committed
 * @param {boolean} penDown the pen's state before the first point
 * @returns {{ count: number, down: boolean }} how many points the move takes, and the pen's state after them
 */
export const takeMove = (pending, penDown) => {
    let count = 0;
    let down = penDown;

    while (count < pending.length && count < MOVE_POINTS) {
        down = pending[count].down;
        count++;

        if (!down) {
            break;
        }
    }

    return { count, down };
};
