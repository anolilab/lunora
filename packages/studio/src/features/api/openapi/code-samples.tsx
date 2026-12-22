import type { ReactElement } from "react";
import { useCallback, useMemo, useState } from "react";

import { Button } from "../../../components/ui/button";
import { useT } from "../../../i18n/i18n-context";
import { copyToClipboard } from "../../../lib/internal";
import type { ApiOperation } from "./openapi-model";
import buildRestRequest from "./rest-request";
import { useOperationRun } from "./run-context";
import { exampleForSchema } from "./schema-view";

/** The languages the sample switcher offers. */
type Sample = "lunora" | "curl" | "javascript";

const SAMPLE_ORDER: ReadonlyArray<Sample> = ["curl", "javascript", "lunora"];
const SAMPLE_LABEL: Record<Sample, string> = { lunora: "Lunora", curl: "cURL", javascript: "JavaScript" };

/** Map an RPC `functionPath` (`file:export`) onto its generated typed handle, e.g. `api.messages.list`. */
const apiReferenceOf = (functionPath: string): string => `api.${functionPath.replaceAll(/[/:]/g, ".")}`;

/** The arguments in the console's editor, or the schema's example while the editor does not hold valid JSON. */
const sampleArgs = (operation: ApiOperation, argsText: string): unknown => {
    try {
        return JSON.parse(argsText) as unknown;
    } catch {
        return exampleForSchema(operation.argsSchema) ?? {};
    }
};

/** Build the sample source for a given language. */
const sampleSource = (sample: Sample, operation: ApiOperation, server: string, argsText: string): string => {
    const parsedArgs = sampleArgs(operation, argsText);
    const request = buildRestRequest(operation, parsedArgs);
    const url = `${server}${request.path}`;
    const body = JSON.stringify(operation.functionPath === undefined ? request.body : { args: parsedArgs, functionPath: operation.functionPath }, undefined, 2);
    const args = JSON.stringify(parsedArgs, undefined, 2);

    switch (sample) {
        case "curl": {
            const hasBody = operation.method !== "GET" && operation.method !== "HEAD";
            const lines = [`curl -X ${operation.method} ${JSON.stringify(url)}`];

            if (hasBody) {
                lines.push(`  -H "Content-Type: application/json"`, `  -d '${body.replaceAll("'", String.raw`'\''`)}'`);
            }

            return lines.join(" \\\n");
        }
        case "lunora": {
            if (operation.functionPath === undefined) {
                return `await fetch(${JSON.stringify(request.path)}, { method: ${JSON.stringify(operation.method)} });`;
            }

            const method = operation.kind ?? "query";

            // Emit the public, documented surface — the generated `api.*` handle —
            // not the internal `{ __lunoraRef }` admin escape hatch.
            return `import { useLunora } from "@lunora/react";\nimport { api } from "./_generated/api";\n\nconst client = useLunora();\nawait client.${method}(${apiReferenceOf(operation.functionPath)}, ${args});`;
        }
        default: {
            const hasBody = operation.method !== "GET" && operation.method !== "HEAD";
            const init = hasBody
                ? `{\n  method: ${JSON.stringify(operation.method)},\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${body}),\n}`
                : `{ method: ${JSON.stringify(operation.method)} }`;

            return `const response = await fetch(${JSON.stringify(url)}, ${init});\nconst data = await response.json();`;
        }
    }
};

interface CodeSamplesProps {
    readonly operation: ApiOperation;
    /** Server origin to prefix paths with in the samples (empty → same-origin). */
    readonly server: string;
}

/**
 * The right-rail request samples: a small language switcher (cURL / JavaScript /
 * Lunora client) over the selected operation and the arguments in the console's
 * editor, each copy-paste ready. Mirrors the
 * code panel in Scalar's three-column layout, but rendered with the studio's own
 * primitives — no embedded Vue app.
 */
const CodeSamples = ({ operation, server }: CodeSamplesProps): ReactElement => {
    const t = useT();
    const { argsText } = useOperationRun();
    const [sample, setSample] = useState<Sample>("curl");

    // Studio is bundled with esbuild and no React Compiler (see packem.config.ts),
    // so these memoizations are load-bearing, not redundant — removing them would
    // re-run sampleSource and re-create the callbacks on every render.
    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization
    const source = useMemo(() => sampleSource(sample, operation, server, argsText), [argsText, sample, operation, server]);

    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization
    const onCopy = useCallback((): void => {
        copyToClipboard(source);
    }, [source]);

    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization
    const onSelect = useCallback((event: React.MouseEvent<HTMLButtonElement>): void => {
        setSample(event.currentTarget.dataset.sample as Sample);
    }, []);

    return (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card" data-testid="api-code-samples">
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <div className="flex gap-1" role="tablist">
                    {SAMPLE_ORDER.map((key) => (
                        <button
                            aria-selected={sample === key}
                            className="rounded px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-muted aria-selected:font-medium aria-selected:text-foreground"
                            data-sample={key}
                            data-testid={`api-sample-${key}`}
                            key={key}
                            onClick={onSelect}
                            role="tab"
                            type="button"
                        >
                            {SAMPLE_LABEL[key]}
                        </button>
                    ))}
                </div>
                <Button data-testid="api-sample-copy" onClick={onCopy} size="xs" type="button" variant="ghost">
                    {t("Copy")}
                </Button>
            </div>
            <pre className="overflow-auto px-3 pb-3 font-mono text-xs" data-testid="api-sample-source">
                {source}
            </pre>
        </div>
    );
};

export default CodeSamples;
