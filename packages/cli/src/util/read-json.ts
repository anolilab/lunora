/**
 * A successful response's body parsed as JSON.
 *
 * The `SyntaxError` that `Response.json()` and `JSON.parse` raise quotes the start of the body
 * raw, terminal control sequences included, and the CLI logs a thrown message as it is. A body
 * that does not parse therefore fails with a message that names `what` and quotes nothing. Any
 * other failure (the body stream breaking off) is rethrown unchanged.
 */
const readJson = async <T>(response: { json: () => Promise<unknown> }, what: string): Promise<T> => {
    try {
        return (await response.json()) as T;
    } catch (error) {
        if (error instanceof SyntaxError) {
            // eslint-disable-next-line preserve-caught-error -- the cause's message quotes the body raw, which is what this error exists to drop
            throw new SyntaxError(`${what} is not JSON`);
        }

        throw error;
    }
};

export default readJson;
