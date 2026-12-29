/** Shared by the size and startup budget gates (`check-*-size.js`, `check-worker-startup.js`). */

export const fail = (message) => {
    process.stderr.write(`${message}\n`);
    process.exit(1);
};

export const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
