/**
 * Pure utilities for exporting the schema diagram as PNG, SVG, or JSON.
 *
 * PNG/SVG export uses `html-to-image` (React Flow's recommended approach) with
 * `getNodesBounds` + `getViewportForBounds` to frame every node at a
 * predictable resolution regardless of the current pan/zoom. JSON export
 * serialises the current React Flow `nodes`/`edges` graph to a blob.
 *
 * The download helper (`triggerDownload`) is kept separate so tests can verify
 * the serializer without touching `document.body`.
 */

import { LunoraError } from "@lunora/errors";
import type { Edge, Node } from "@xyflow/react";
import { getNodesBounds, getViewportForBounds } from "@xyflow/react";
import { toBlob, toSvg } from "html-to-image";

/** Target canvas size for PNG/SVG rasterisation (in logical pixels). */
const IMAGE_WIDTH = 1920;
const IMAGE_HEIGHT = 1080;

/** Padding around the node bounds, so edges don't clip at the frame edge. */
const IMAGE_PADDING = 32;

/**
 * Upper bound on a PNG rasterisation. html-to-image settles `toBlob` only through its
 * image's load, error and decode callbacks, so anything that never fires one of them leaves the
 * export pending for ever; without a bound it never reports an error.
 */
const PNG_EXPORT_TIMEOUT_MS = 30_000;

/**
 * The `toBlob` call that has not settled yet. It outlives a timed-out export, so it is cleared when
 * `toBlob` settles rather than when the timeout fires; until then a retry would stack a second
 * rasterisation on top of the first.
 */
let pendingRasterisation: Promise<Blob | null> | undefined;

/**
 * The serialised form of the graph written to the JSON export.
 * Identical in structure to the React Flow node/edge arrays so the file is
 * re-importable by any React Flow consumer.
 */
interface DiagramJsonExport {
    edges: Edge[];
    exportedAt: string;
    nodes: Node[];
}

/**
 * Append a temporary anchor element to the document, click it, then
 * remove it. Works in every modern browser; no server round-trip required.
 */
const triggerDownload = (href: string, filename: string): void => {
    const link = globalThis.document.createElement("a");

    link.href = href;
    link.download = filename;
    globalThis.document.body.append(link);
    link.click();
    link.remove();
};

/** Trigger a browser download of `blob` through a short-lived object URL. */
const downloadBlob = (blob: Blob, filename: string): void => {
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- browser-only file download; this file is studio-side only
    const url = globalThis.URL.createObjectURL(blob);

    triggerDownload(url, filename);
    // Defer revocation off the click's synchronous turn: some browsers fetch blob:
    // URLs asynchronously, so revoking in the same tick can abort the download.
    globalThis.setTimeout(() => {
        // eslint-disable-next-line n/no-unsupported-features/node-builtins -- browser-only; pairs with createObjectURL above
        globalThis.URL.revokeObjectURL(url);
    }, 0);
};

/**
 * Serialise `nodes` + `edges` to a JSON blob and trigger a browser download.
 * Pure function: does not depend on any DOM element beyond `document.body`.
 */
const exportDiagramAsJson = (nodes: Node[], edges: Edge[], filename = "schema-diagram.json"): void => {
    const payload: DiagramJsonExport = {
        edges,
        exportedAt: new Date().toISOString(),
        nodes,
    };
    const json = JSON.stringify(payload, undefined, 2);
    downloadBlob(new globalThis.Blob([json], { type: "application/json" }), filename);
};

/**
 * Compute the viewport transform that centres all `nodes` inside a
 * `width x height` canvas with `padding` on every side.
 *
 * Wraps `getNodesBounds` + `getViewportForBounds` from `@xyflow/react` so the
 * call site just passes the current node list and the desired output size.
 */
const viewportForExport = (nodes: Node[], width: number, height: number, padding: number): { transform: [number, number, number]; zoom: number } => {
    const bounds = getNodesBounds(nodes);
    const { x, y, zoom } = getViewportForBounds(bounds, width, height, 0.1, 2, padding);

    return { transform: [x, y, zoom], zoom };
};

/** The `html-to-image` options both image formats share: every node framed on a fixed-size canvas. */
const captureOptions = (nodes: Node[]): NonNullable<Parameters<typeof toSvg>[1]> => {
    const [tx, ty, scale] = viewportForExport(nodes, IMAGE_WIDTH, IMAGE_HEIGHT, IMAGE_PADDING).transform;

    return {
        backgroundColor: "#ffffff",
        height: IMAGE_HEIGHT,
        style: {
            transform: `translate(${tx.toString()}px, ${ty.toString()}px) scale(${scale.toString()})`,
            transformOrigin: "top left",
            width: `${IMAGE_WIDTH.toString()}px`,
        },
        width: IMAGE_WIDTH,
    };
};

const withPngExportTimeout = async <T>(work: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = globalThis.setTimeout(() => {
            // This does not cancel the rasterisation, it only stops awaiting it; a blob that arrives
            // later is dropped by the race and never downloaded.
            reject(new LunoraError("INTERNAL", "PNG export timed out"));
        }, PNG_EXPORT_TIMEOUT_MS);
    });

    try {
        return await Promise.race([work, timeout]);
    } finally {
        globalThis.clearTimeout(timer);
    }
};

/**
 * Export the React Flow diagram as a PNG image and trigger a browser download.
 * @param viewportElement The `.react-flow__viewport` element.
 * @param nodes Current React Flow node list (from `useNodes()`).
 * @param filename Suggested filename (default `schema-diagram.png`).
 */
const exportDiagramAsPng = async (viewportElement: HTMLElement, nodes: Node[], filename = "schema-diagram.png"): Promise<void> => {
    const options = captureOptions(nodes);

    if (pendingRasterisation !== undefined) {
        throw new LunoraError("INTERNAL", "A PNG export is still running");
    }

    const rasterisation = toBlob(viewportElement, options);
    const release = (): void => {
        pendingRasterisation = undefined;
    };

    pendingRasterisation = rasterisation;
    rasterisation.then(release).catch(release);

    const blob = await withPngExportTimeout(rasterisation);

    if (blob === null) {
        throw new LunoraError("INTERNAL", "html-to-image produced no blob");
    }

    downloadBlob(blob, filename);
};

/**
 * Export the React Flow diagram as an SVG and trigger a browser download.
 * @param viewportElement The `.react-flow__viewport` element.
 * @param nodes Current React Flow node list (from `useNodes()`).
 * @param filename Suggested filename (default `schema-diagram.svg`).
 */
const exportDiagramAsSvg = async (viewportElement: HTMLElement, nodes: Node[], filename = "schema-diagram.svg"): Promise<void> => {
    const svgDataUrl = await toSvg(viewportElement, captureOptions(nodes));

    triggerDownload(svgDataUrl, filename);
};

export type { DiagramJsonExport };
export { exportDiagramAsJson, exportDiagramAsPng, exportDiagramAsSvg, PNG_EXPORT_TIMEOUT_MS, viewportForExport };
