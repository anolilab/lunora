/** One text field out of a `FormData`, or `""` for a `File` or a missing field, which `String(...)` would stringify. */
export const textField = (form: FormData, name: string): string => {
    const value = form.get(name);

    return typeof value === "string" ? value : "";
};
