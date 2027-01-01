import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readProjectConfigLiterals, resolveServiceBindings, runCodegen } from "../src/index";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "fixtures", "simple");

let workdir: string;

const write = (relative: string, source: string): void => {
    const path = join(workdir, relative);

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source, "utf8");
};

const generated = (name: string): string => readFileSync(join(workdir, "lunora", "_generated", name), "utf8");

const writeParser = (): void => {
    write("services/parser/wrangler.jsonc", `{ "name": "parser-worker", "main": "src/index.ts" }\n`);
    write("services/parser/src/index.ts", `export default { fetch: async () => new Response("parsed") };\n`);
};

const writeGateway = (): void => {
    write("services/gateway/wrangler.jsonc", `{ "name": "gateway-worker", "main": "src/index.ts" }\n`);
    write("services/gateway/src/index.ts", `export class Gateway { async complete(prompt: string): Promise<string> { return prompt; } }\n`);
};

const config = (body: string): void => {
    write("lunora.config.ts", `export default {\n${body}\n};\n`);
};

const codegen = (): void => {
    runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });
};

describe("service call identity", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-service-identity-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        write("wrangler.jsonc", `{ "name": "dashboard", "main": "lunora/server.ts" }\n`);
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("an app that declares neither identity nor incomingCalls", () => {
        it("emits no identity, no caller, no worker option, and a service spec exactly as before", () => {
            expect.assertions(8);

            writeParser();
            config(`    services: { parser: { dir: "./services/parser" } },`);
            codegen();

            const server = generated("server.ts");
            const shard = generated("shard.ts");

            expect(shard).toContain(`{ binding: "SERVICE_PARSER", name: "parser" }`);
            expect(shard).toContain("const services = createServices(env, LUNORA_SERVICES);");
            expect(shard).not.toContain("serviceCaller");
            expect(shard).not.toContain("getCurrentCaller");
            expect(shard).not.toContain("readServiceCaller");
            expect(server).not.toContain("ServiceCaller");
            expect(generated("app.ts")).not.toContain("options.incomingCalls");
            expect(resolveServiceBindings(workdir)[0]?.identity).toBeUndefined();
        });
    });

    describe("a service that declares identity", () => {
        it("signs its calls with this app's id and the service's own worker name as the audience", () => {
            expect.assertions(4);

            writeParser();
            config(`    services: { parser: { dir: "./services/parser", identity: true } },`);
            codegen();

            const shard = generated("shard.ts");

            expect(shard).toContain(`{ binding: "SERVICE_PARSER", identity: { audience: "parser-worker" }, name: "parser" }`);
            expect(shard).toContain(`createServices(env, LUNORA_SERVICES, { app: "dashboard", callerDepth: caller.serviceCaller?.depth ?? 0 })`);
            // Calling alone does not make this app a callee: no caller on the ctx, no incoming calls on the worker.
            expect(generated("server.ts")).not.toContain("ServiceCaller");
            expect(generated("app.ts")).not.toContain("options.incomingCalls");
        });

        it("takes the audience and the forwarded headers as written, and the app id from serviceApp over the wrangler name", () => {
            expect.assertions(2);

            writeParser();
            config(
                `    serviceApp: "dash",\n    services: { parser: { dir: "./services/parser", identity: { audience: "parsing", forwardHeaders: ["x-api-key"] } } },`,
            );
            codegen();

            expect(generated("shard.ts")).toContain(`identity: { audience: "parsing", forwardHeaders: ["x-api-key"] }`);
            expect(generated("shard.ts")).toContain(`app: "dash"`);
        });

        it("reads quoted option names the same as bare ones, and a backtick app id as a string", () => {
            expect.assertions(2);

            writeParser();
            config(
                '    serviceApp: `dash`,\n    services: { parser: { "dir": "./services/parser", "identity": { "audience": "parsing", "forwardHeaders": ["authorization"] } } },',
            );
            codegen();

            expect(generated("shard.ts")).toContain(`identity: { audience: "parsing", forwardHeaders: ["authorization"] }`);
            expect(generated("shard.ts")).toContain(`app: "dash"`);
        });

        it("reads a parenthesised audience and a forwarded header written with `as const` as the plain strings they are", () => {
            expect.assertions(1);

            writeParser();
            config(`    services: { parser: { dir: "./services/parser", identity: { audience: ("parsing"), forwardHeaders: ["x-tenant" as const] } } },`);
            codegen();

            expect(generated("shard.ts")).toContain(`identity: { audience: "parsing", forwardHeaders: ["x-tenant"] }`);
        });

        it("reads a computed option name as unreadable, since it could be `identity` and an unsigned call would follow", () => {
            expect.assertions(2);

            writeParser();
            config(`    services: { parser: { dir: "./services/parser", [option]: true } },`);

            expect(readProjectConfigLiterals(workdir).services).toStrictEqual({ unreadable: true });

            config(`    services: { parser: { dir: "./services/parser", identity: { [audienceKey]: "x" } } },`);

            expect(readProjectConfigLiterals(workdir).services).toStrictEqual({ unreadable: true });
        });

        it("gives up on the identity settings when a top-level key is computed, since it could be any of them", () => {
            expect.assertions(4);

            writeParser();
            config(`    [appKey]: "billing-api",\n    target: "node",\n    incomingCalls: { dashboard: true },`);

            const literals = readProjectConfigLiterals(workdir);

            expect(literals.serviceAppUnreadable).toBe(true);
            expect(literals.incomingCalls).toStrictEqual({ unreadable: true });
            expect(literals.services).toStrictEqual({ unreadable: true });
            // Settings that cannot be the computed key are still read as written.
            expect(literals.target).toBe("node");
        });

        it("refuses a serviceApp it cannot read, rather than naming the app by its wrangler name", () => {
            expect.assertions(1);

            writeParser();
            config(`    serviceApp: appName,\n    services: { parser: { dir: "./services/parser", identity: true } },`);

            expect(codegen).toThrow(/serviceApp/u);
        });

        it("refuses an RPC entrypoint, since an RPC call carries no header to sign", () => {
            expect.assertions(2);

            writeGateway();
            config(`    services: { gateway: { dir: "./services/gateway", entrypoint: "Gateway", identity: true } },`);

            expect(codegen).toThrow(/RPC entrypoint/u);
            expect(codegen).toThrow(/rpc: false/u);
        });

        it("accepts the same entrypoint called with fetch (rpc: false)", () => {
            expect.assertions(1);

            writeGateway();
            config(`    services: { gateway: { dir: "./services/gateway", entrypoint: "Gateway", identity: true, rpc: false } },`);
            codegen();

            expect(generated("shard.ts")).toContain(`identity: { audience: "gateway-worker" }`);
        });

        it("refuses an identity it cannot read, rather than sending the calls unsigned", () => {
            expect.assertions(3);

            writeParser();

            for (const identity of ["false", "{ audiance: 'x' }", "{ audience: someVariable }"]) {
                config(`    services: { parser: { dir: "./services/parser", identity: ${identity} } },`);

                expect(codegen).toThrow(/services|identity/u);
            }
        });

        it("reads a misspelt identity option as unreadable for every tool that reads the config, not just codegen", () => {
            expect.assertions(1);

            config(`    services: { parser: { dir: "./services/parser", identity: { audiance: "x" } } },`);

            expect(readProjectConfigLiterals(workdir).services).toStrictEqual({ unreadable: true });
        });

        it("refuses an app whose id it cannot find", () => {
            expect.assertions(1);

            rmSync(join(workdir, "wrangler.jsonc"));
            writeParser();
            config(`    services: { parser: { dir: "./services/parser", identity: true } },`);

            expect(codegen).toThrow(/app id is unknown/u);
        });
    });

    describe("an app that declares incomingCalls", () => {
        it("types ctx.caller on every context, wires the shard to read it and the worker to verify it", () => {
            expect.assertions(6);

            config(`    incomingCalls: { dashboard: true, reports: {} },`);
            codegen();

            const server = generated("server.ts");
            const shard = generated("shard.ts");

            expect(server.match(/readonly caller: ServiceCaller \| null;/gu)).toHaveLength(3);
            expect(server).toContain(`import type { ServiceCaller } from`);
            expect(shard).toContain("this.getCurrentCaller()");
            expect(shard).toContain("caller: readServiceCaller,");
            expect(generated("app.ts")).toContain(`options.incomingCalls = { accept: ["dashboard","reports"], app: "dashboard" };`);
            expect(shard).not.toContain("callerDepth");
        });

        it("leaves a service that declares no identity unsigned, even in an app that is itself called", () => {
            expect.assertions(2);

            writeParser();
            config(`    incomingCalls: { dashboard: true },\n    services: { parser: { dir: "./services/parser" } },`);
            codegen();

            expect(generated("shard.ts")).toContain("const services = createServices(env, LUNORA_SERVICES);");
            expect(generated("shard.ts")).not.toContain("callerDepth");
        });

        it("reads each accepted app off the literal keys", () => {
            expect.assertions(1);

            config(`    incomingCalls: { dashboard: true, "billing-ui": {} },`);

            expect(readProjectConfigLiterals(workdir).incomingCalls).toStrictEqual({ accept: ["dashboard", "billing-ui"] });
        });

        it("refuses an option it does not implement, rather than ignoring a restriction the config states", () => {
            expect.assertions(4);

            for (const entry of ["{ user: true }", "{ functions: ['a.b'] }", "false", "someVariable"]) {
                config(`    incomingCalls: { dashboard: ${entry} },`);

                expect(codegen).toThrow(/incomingCalls/u);
            }
        });

        it("refuses an incomingCalls it cannot read as a literal, so it never reads as accept-nobody", () => {
            expect.assertions(1);

            config(`    incomingCalls: buildAccepted(),`);

            expect(codegen).toThrow(/incomingCalls/u);
        });
    });

    describe("a target that supports services but rates serviceIdentity unsupported (celld)", () => {
        it("drops the service that declared an identity rather than send its calls unsigned, and keeps one that did not", () => {
            expect.assertions(7);

            writeParser();
            writeGateway();
            config(
                `    target: "celld",\n    incomingCalls: { dashboard: true },\n    services: { gateway: { dir: "./services/gateway", entrypoint: "Gateway", rpc: false }, parser: { dir: "./services/parser", identity: true } },`,
            );

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            // No ctx.services.parser at all: a type error for the author, and no unsigned call at runtime.
            expect(generated("shard.ts")).not.toContain(`"SERVICE_PARSER"`);
            expect(generated("server.ts")).not.toContain("readonly parser:");
            // The service that never asked for an identity is untouched.
            expect(generated("shard.ts")).toContain(`{ binding: "SERVICE_GATEWAY", name: "gateway" }`);
            expect(generated("shard.ts")).toContain("const services = createServices(env, LUNORA_SERVICES);");
            expect(generated("server.ts")).not.toContain("ServiceCaller");
            expect(generated("app.ts")).not.toContain("options.incomingCalls");
            expect(
                result.platformDiagnostics.some((entry) => entry.name === "platform_unsupported_feature" && entry.message.includes("signed caller identity")),
            ).toBe(true);
        });
    });

    describe("a target that rates serviceIdentity unsupported", () => {
        it("sends the calls unsigned and omits ctx.caller and the worker option, with a platform diagnostic", () => {
            expect.assertions(4);

            writeParser();
            config(`    target: "node",\n    incomingCalls: { dashboard: true },\n    services: { parser: { dir: "./services/parser", identity: true } },`);

            const result = runCodegen({ projectRoot: workdir, wranglerQueueProducers: [] });

            expect(generated("shard.ts")).not.toContain("identity: {");
            expect(generated("server.ts")).not.toContain("ServiceCaller");
            expect(generated("app.ts")).not.toContain("options.incomingCalls");
            expect(
                result.platformDiagnostics.some((entry) => entry.name === "platform_unsupported_feature" && entry.message.includes("signed caller identity")),
            ).toBe(true);
        });
    });
});
