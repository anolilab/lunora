/**
 * How long a person has to review a write before the confirmation lapses: ten minutes.
 *
 * One number for both confirmation paths. A digest is confirmable for this long, and an
 * elicitation prompt waits this long for an answer. Its own module so the prompt, which
 * `./compose` reaches, does not pull the digest code (and its imports) into every
 * consumer of `createToolServer`, including the Workers-safe `./docs` entry.
 */
const REVIEW_WINDOW_MS: number = 10 * 60 * 1000;

export default REVIEW_WINDOW_MS;
