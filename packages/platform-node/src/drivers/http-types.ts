import type { DrainOptions, DrainResult } from "../drain-deadline";
import type { NodeClientEnd } from "../node-socket-pair";

/** A listening server. */
export interface NodeHttpServer {
    /** Stop accepting connections and end every open one, streams included. */
    close: () => Promise<void>;

    /**
     * Stop accepting connections, then wait until every HTTP response that was in progress when the drain began has been written
     * to the end or its client has gone, or until the deadline passes (`timeoutMs`, 30 s by default). A request that still
     * arrives on an open connection is answered with keep-alive off and is not waited for. Event streams (`text/event-stream`)
     * and WebSockets are endless by design and are not waited for; {@link NodeHttpServer.close} ends them. Resolves with what was
     * still unfinished when the deadline passed, which it also logs.
     */
    drain: (options?: DrainOptions) => Promise<DrainResult>;
    /** The `http://host:port` origin the server answers on. */
    origin: string;
}

/** What a listener driver starts from, with the public options already checked. */
export interface HttpListenerOptions {
    fetch: (request: Request) => Promise<Response> | Response;
    host: string;
    /** The configured public origin, or `undefined` to build request URLs on the bound address. */
    origin: string | undefined;
    /** `0` for a free ephemeral port. */
    port: number;
    /** Let other listeners bind the same port, so the system spreads connections over them. */
    reusePort: boolean;

    /**
     * The client end an accepted upgrade's response carries. Handed in, not imported: the pending upgrades live in a module-level
     * map, and a driver is built as a file of its own, so an import would give it a second, always empty copy.
     */
    takeUpgradeClient: (response: Response) => NodeClientEnd | undefined;
}

/**
 * Starts the listener and resolves once it accepts connections. `./http.node` serves over `node:http` and `ws`, `./http.bun` over
 * `Bun.serve`; the `#http` import condition picks one when the module resolves, never a check at run time.
 */
export type StartHttpListener = (options: HttpListenerOptions) => Promise<NodeHttpServer>;
