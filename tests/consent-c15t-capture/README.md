# c15t 3.3.0 client capture

Records the `/c15t` requests the `@c15t/react@3.3.0` client sends in Chromium, and regenerates the fixtures in
[`plans/695-fixtures/`](../../plans/695-fixtures/README.md). The backend is the real `@c15t/backend@3.3.0`, run in
this process on SQLite. The findings and the scenario list are in the fixtures README.

## Setup

The pinned dependencies are in `pinned-package.json`. Run the harness from a copy outside the repository:

1. Copy this folder to a scratch directory, and copy `pinned-package.json` there as `package.json`.
2. `npm install --no-package-lock` in that directory.
3. Set `CHROME_EXECUTABLE` to a Chromium binary. If it is unset, playwright-core uses the Chromium it has installed
   (`npx playwright-core install chromium`). The run was checked with `CHROME_EXECUTABLE` set.
4. Allow outbound network to `https://gvl.inth.app`. The IAB scenario's backend fetches the Global Vendor List there.

Do not leave a `package.json` in this folder. `tests/*` is a pnpm workspace, so one here changes the importers in
`pnpm-lock.yaml`, and every later `pnpm` command in the repository tries to install.

Node.js 24 was used (24.20).

## Run

From the scratch directory:

```sh
node build.mjs                 # bundles app/*.jsx into app/*.js and app/*.css
node run.mjs                   # starts both backends, drives the scenarios, writes out/
node extract.mjs <fixture file> # writes the fixture JSON, for example the repository's plans/695-fixtures file
```

`run.mjs` deletes `out/server-requests.jsonl` and each backend's SQLite file, then runs every scenario in order. It
also writes `out/storage-probe.json`, which `extract.mjs` reads. `out/` and the built bundles are gitignored.

Format the fixture JSON in the repository with `pnpm exec oxfmt <file>` from the repository root. That is a
repository command, so run it there, not in the scratch directory.

## Files

- `app/main.jsx`: the plain page. `ConsentProvider` with `hosted({ backendURL: "/c15t" })`, the banner and the dialog.
- `app/variant.jsx`: the same page with one flow selected by `?flow=`: `identity` (a sign-in button that calls
  `useIdentify()`), `experiment` (an `experiment` option), or `iab` (`IABProvider` and the IAB banner and dialog).
- `stub.mjs`: serves the pages and mounts the backend under `/c15t`. It stands in for the edge by adding
  `cf-ipcountry`, and for the customer's server by signing identity tokens (`/__test/identity-token`). The signing
  key is random for each run.
- `run.mjs`: the scenarios, and the storage probe. The probe removes one storage item at a time and records the
  `stored` flag of the next init. Its exchanges are not logged.
- `extract.mjs`: turns the log into the fixture JSON. It replaces the identity token's value with its length.
- `pinned-package.json`: the exact versions the fixtures record.

## Notes

- `@c15t/schema` and `@c15t/translations` are not listed. The backend and the client pin them themselves
  (`@c15t/schema@3.2.0`, `@c15t/translations@3.2.2`).
- The pins are exact, not catalog references. The fixtures record React 18.3.1, while the repository catalog is on
  React 19. Moving these to `catalog:` would change the captured client.
- Joining this folder to the pnpm workspace is a decision for the maintainers. Doing it means regenerating
  `pnpm-lock.yaml` with `pnpm install --lockfile-only`, and the repository's workspace globs would then include it.
