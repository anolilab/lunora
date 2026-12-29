/**
 * The single source of the languages and storage strategies a `.searchIndex()`
 * can declare; the types derive from these lists. The bundler inlines them into
 * each `dist`, so `@lunora/server` and the storage layer share them without a
 * runtime dependency edge.
 */

/**
 * Every accepted value, sorted, so an error message can list what *is*
 * accepted without re-sorting. `"none"` is explicit rather than absent: it
 * means "fold, but drop nothing", which is also what an index with no declared
 * language gets.
 */
export const SEARCH_LANGUAGES = ["de", "en", "es", "fr", "it", "nl", "none", "pt"] as const;

/** A declared analysis language, derived from the list above. */
export type SearchLanguage = (typeof SEARCH_LANGUAGES)[number];

/**
 * How a search index is stored. `"portable"` promises identical behaviour on
 * every backend; `"native"` opts into the engine's own full-text index where it
 * has one, trading that promise for its speed.
 */
export const SEARCH_STRATEGIES = ["native", "portable"] as const;

/** A declared storage strategy, derived from the list above. */
export type SearchStrategy = (typeof SEARCH_STRATEGIES)[number];

/** Membership test over {@link SEARCH_STRATEGIES}, narrowing as it goes. */
export const isSearchStrategy = (value: string): value is SearchStrategy => (SEARCH_STRATEGIES as ReadonlyArray<string>).includes(value);

/** Membership test over {@link SEARCH_LANGUAGES}, narrowing as it goes. */
export const isSearchLanguage = (value: string): value is SearchLanguage => (SEARCH_LANGUAGES as ReadonlyArray<string>).includes(value);
