/** `{ docsUrl }` for a server error frame that carried a string link, else `{}`, so an error never holds a non-string `docsUrl`. */
const frameDocumentationUrlOption = (value: unknown): { docsUrl?: string } => (typeof value === "string" ? { docsUrl: value } : {});

export default frameDocumentationUrlOption;
