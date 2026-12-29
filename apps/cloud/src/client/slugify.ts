/** Derive a url-safe slug from a free-text name (mirrors the server's own). */
export const slugify = (value: string): string => {
    let out = "";
    let dash = false;

    for (const char of value.toLowerCase()) {
        if ((char >= "a" && char <= "z") || (char >= "0" && char <= "9")) {
            out += char;
            dash = false;
        } else if (!dash && out.length > 0) {
            out += "-";
            dash = true;
        }
    }

    while (out.endsWith("-")) {
        out = out.slice(0, -1);
    }

    return out;
};
