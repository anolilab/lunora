/**
 * One text field out of a `FormData`.
 *
 * `FormData.get` is typed `string | File | null`, so `String(form.get(name) ?? "")`
 * stringifies a `File` to `"[object File]"`, which a file input sharing a text
 * field's name would submit. Narrowing yields `""` for anything that is not text.
 */
export const textField = (form: FormData, name: string): string => {
    const value = form.get(name);

    return typeof value === "string" ? value : "";
};
