/**
 * Let the event loop go round often enough for anything that is ready to happen: a message between two ports of this thread
 * takes one turn each way.
 */
const eventLoopTurns = async (turns = 50): Promise<void> => {
    for (let turn = 0; turn < turns; turn += 1) {
        // eslint-disable-next-line no-await-in-loop -- one turn after the other is the point
        await new Promise((resolve) => {
            setImmediate(resolve);
        });
    }
};

export default eventLoopTurns;
