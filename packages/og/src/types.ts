/**
 * One element of the tree to render. A React element created by JSX has this shape, and so does a
 * plain object literal, so a Worker can describe a card without a JSX runtime.
 */
export interface OgElement {
    readonly key?: number | string | null;
    // `unknown` props and the constructor form match React 19's default `ReactElement`. satori rejects a class
    // component at render time ("Class component is not supported"); only function components render.
    readonly props: unknown;
    readonly type: string | (abstract new (...args: never) => unknown) | ((props: never) => unknown);
}

export type OgNode = bigint | boolean | number | OgElement | ReadonlyArray<OgNode> | string | null | undefined;

export type OgFontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

export interface OgFont {
    /** TTF, OTF or WOFF bytes. satori cannot decode WOFF2. */
    readonly data: ArrayBuffer | Uint8Array;
    readonly lang?: string;
    /** The family name the tree's `fontFamily` styles refer to. */
    readonly name: string;
    readonly style?: "italic" | "normal";
    readonly weight?: OgFontWeight;
}

export interface OgImageOptions {
    /**
     * The fonts the tree's text is set in. Required whenever the tree contains text: nothing is bundled
     * and no system font exists on workerd.
     */
    readonly fonts: ReadonlyArray<OgFont>;

    /**
     * Whole pixels; `width * height` may be at most 4,000,000.
     * @default 630
     */
    readonly height?: number;

    /**
     * Whole pixels; `width * height` may be at most 4,000,000.
     * @default 1200
     */
    readonly width?: number;
}

export interface OgImageResponseOptions extends OgImageOptions {
    /**
     * Merged over the defaults, so a `cache-control` here replaces the default `no-store`. Set a public policy
     * only for a card that is the same for every visitor.
     */
    readonly headers?: HeadersInit;
}
