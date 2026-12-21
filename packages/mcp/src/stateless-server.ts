/**
 * Which servers are being driven through a stateless transport.
 *
 * A stateless request has no session: the client's `initialize`, which is where capabilities arrive, happened on a
 * different server instance, so there is no one to ask. `serveStateless` is the one place every stateless handler
 * funnels through, so it marks the server there and `humanApprovalFor` refuses to elicit for a marked one, whatever
 * `elicitWrites` the server was built with. Its own module so `./elicitation` reaches it without the transport.
 */
const statelessServers = new WeakSet<object>();

/** Record that `server` serves a request without a session. */
const markStateless = (server: object): void => {
    statelessServers.add(server);
};

/** Whether `server` was handed to `serveStateless`. */
const isStateless = (server: object): boolean => statelessServers.has(server);

export { isStateless, markStateless };
