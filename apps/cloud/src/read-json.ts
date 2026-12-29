/**
 * Widen `Response.json()` from `unknown` to `T` in one place: a call-site cast
 * reads as redundant to `no-unnecessary-type-assertion`, yet `tsc` needs it.
 * It does NOT validate: treat the result as untrusted.
 */
const readJson = async <T>(response: Response): Promise<T> => {
    const body: unknown = await response.json();

    return body as T;
};

export default readJson;
