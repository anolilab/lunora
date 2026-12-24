import type { ReactElement } from "react";

/** The doctype mail clients expect, in place of the HTML5 one React writes. */
const DOCTYPE = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';

const REACT_DOCTYPE = /<!DOCTYPE.*?>/u;

/** The preload hint React adds to the head for every `<img>`. No mail client reads it. */
const IMAGE_PRELOAD_LINK = /<link rel="preload" as="image"[^>]*>/gu;

/** One line per table cell, a link's address only where it differs from its text, and no images. */
const TEXT_SELECTORS = [
    { format: "skip", selector: "img" },
    { format: "skip", selector: "title" },
    { format: "skip", selector: "[data-skip-in-text=true]" },
    { options: { hideLinkHrefIfSameAsText: true, linkBrackets: false }, selector: "a" },
    { format: "dataTable", selector: '[data-text-format="dataTable"]' },
    { format: "block", options: { leadingLineBreaks: 1, trailingLineBreaks: 1 }, selector: "td" },
    { format: "block", options: { leadingLineBreaks: 1, trailingLineBreaks: 1 }, selector: "th" },
];

const renderHtml = async (element: ReactElement): Promise<string> => {
    const [{ createElement, Suspense }, { renderToReadableStream }] = await Promise.all([import("react"), import("react-dom/server")]);

    const { promise: failed, reject } = Promise.withResolvers<never>();
    const rendered = (async (): Promise<string> => {
        // React streams an error below a Suspense boundary as an empty slot. `onError` is the only
        // place it shows up, and a mail with a hole in it must not go out.
        const stream = await renderToReadableStream(createElement(Suspense, undefined, element), {
            onError: reject,
            progressiveChunkSize: Number.POSITIVE_INFINITY,
        });

        await stream.allReady;

        return new Response(stream).text();
    })();

    return Promise.race([failed, rendered]);
};

/**
 * Render a React element to an HTML/text pair suitable for inlining into a
 * provider payload.
 *
 * React's server renderer and the text converter are imported lazily, so their
 * top-level evaluation is deferred until the first React render instead of
 * running on cold start. Bundlers may still include the code.
 */
const renderEmail = async (element: ReactElement): Promise<{ html: string; text: string }> => {
    const [{ default: htmlToText }, markup] = await Promise.all([import("@visulima/email/template/html-to-text"), renderHtml(element)]);
    const html = DOCTYPE + markup.replaceAll(IMAGE_PRELOAD_LINK, "").replace(REACT_DOCTYPE, "");

    return { html, text: htmlToText(html, { selectors: TEXT_SELECTORS, wordwrap: false }) };
};

export default renderEmail;
