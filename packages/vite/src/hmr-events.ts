/**
 * Custom HMR event the Lunora Vite plugin sends on the client environment's hot channel after a
 * successful codegen run. It is non-destructive: WebSocket subscriptions, optimistic state, the
 * offline queue and form state survive a schema save.
 *
 * Its own module so `codegen-plugin` keeps a sole default export. There is no first-party client
 * listener: `import.meta.hot` is `undefined` in pre-bundled dependencies.
 */
const LUNORA_API_UPDATED_EVENT = "lunora:api-updated";

export default LUNORA_API_UPDATED_EVENT;
