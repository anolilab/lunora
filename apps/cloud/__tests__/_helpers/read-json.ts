/**
 * `Response.json()` is `unknown`, and `no-unnecessary-type-assertion` flags the per-site
 * casts that `tsc` needs, so the conversion is declared once here.
 */
const readJson = async <T>(response: Response): Promise<T> => {
    const body: unknown = await response.json();

    return body as T;
};

export default readJson;
