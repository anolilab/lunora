import { describe, expect, it } from "vitest";

import { BUILT_IN_LOCALIZATIONS, DEFAULT_LOCALIZATION, resolveLocalization } from "../../src/core/localization";
import { scopeLabels } from "../../src/core/oauth-provider";

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).toSorted((a, b) => a.localeCompare(b));
const sortedKeys = (table: object): string[] => Object.keys(table).toSorted((a, b) => a.localeCompare(b));

describe("built-in localizations", () => {
    const englishKeys = sortedKeys(DEFAULT_LOCALIZATION);

    describe.each(Object.entries(BUILT_IN_LOCALIZATIONS))("%s", (_locale, table) => {
        it("has exactly the English keys", () => {
            expect(sortedKeys(table)).toStrictEqual(englishKeys);
        });

        it("keeps every placeholder token", () => {
            for (const key of englishKeys) {
                expect(placeholders(table[key as keyof typeof table]), key).toStrictEqual(
                    placeholders(DEFAULT_LOCALIZATION[key as keyof typeof DEFAULT_LOCALIZATION]),
                );
            }
        });
    });
});

describe(resolveLocalization, () => {
    it("defaults to English", () => {
        expect(resolveLocalization()).toStrictEqual(DEFAULT_LOCALIZATION);
    });

    it("selects a built-in table, including from a regional tag", () => {
        expect(resolveLocalization(undefined, "de").signIn).toBe("Anmelden");
        expect(resolveLocalization(undefined, "de-AT").signIn).toBe("Anmelden");
    });

    it("falls back to English for an unknown locale", () => {
        expect(resolveLocalization(undefined, "xx")).toStrictEqual(DEFAULT_LOCALIZATION);
    });

    it("layers app tables over the built-in one, then explicit overrides", () => {
        const resolved = resolveLocalization({ signUp: "Los" }, "de", { de: { signIn: "Einloggen", signUp: "x" } });

        expect(resolved.signIn).toBe("Einloggen");
        expect(resolved.signUp).toBe("Los");
        expect(resolved.signOut).toBe("Abmelden");
    });

    it("reads an underscore tag like a hyphenated one", () => {
        expect(resolveLocalization(undefined, "de_DE").signIn).toBe("Anmelden");
        expect(resolveLocalization(undefined, "fr_CA", { "fr-CA": { signIn: "Ouvrir" } }).signIn).toBe("Ouvrir");
    });

    it("layers the language before the region at each level", () => {
        const resolved = resolveLocalization(undefined, "de-AT", {
            de: { signIn: "Einloggen", signUp: "Registrieren" },
            "de-AT": { signUp: "Servus" },
        });

        // The app's `de` entry survives under its `de-AT` entry, and both beat the built-in table.
        expect(resolved.signIn).toBe("Einloggen");
        expect(resolved.signUp).toBe("Servus");
        expect(resolved.signOut).toBe("Abmelden");
    });

    it("layers the script level of a three-part tag between the language and the full tag", () => {
        const resolved = resolveLocalization(undefined, "zh-Hant-TW", {
            zh: { signIn: "zh", signOut: "zh", signUp: "zh" },
            "zh-Hant": { signOut: "zh-Hant", signUp: "zh-Hant" },
            "zh-Hant-TW": { signUp: "zh-Hant-TW" },
        });

        expect([resolved.signIn, resolved.signOut, resolved.signUp]).toStrictEqual(["zh", "zh-Hant", "zh-Hant-TW"]);
    });

    it("shows the raw scope when a localization object carries an empty label", () => {
        const localization = { ...DEFAULT_LOCALIZATION, scopeEmail: "", scopeProfile: undefined } as unknown as typeof DEFAULT_LOCALIZATION;

        expect(scopeLabels("email profile", localization)).toStrictEqual(["email", "profile"]);
    });

    it("keeps the built-in string where an app table leaves a gap", () => {
        const resolved = resolveLocalization(undefined, "de", { de: { signIn: "", signUp: undefined } });

        expect(resolved.signIn).toBe("Anmelden");
        expect(resolved.signUp).toBe(BUILT_IN_LOCALIZATIONS.de?.signUp);
        expect(resolved.signUp).not.toBe("");
    });

    it("keeps the built-in string where the overrides leave a gap", () => {
        const resolved = resolveLocalization({ signIn: "", signOut: "Tschüss", signUp: undefined }, "de");

        expect(resolved.signIn).toBe("Anmelden");
        expect(resolved.signUp).toBe(BUILT_IN_LOCALIZATIONS.de?.signUp);
        expect(resolved.signOut).toBe("Tschüss");
    });

    it("keeps the English default for a gap in an app-only locale", () => {
        expect(resolveLocalization(undefined, "fr", { fr: { signIn: "" } }).signIn).toBe(DEFAULT_LOCALIZATION.signIn);
    });

    it("translates the consent scope labels", () => {
        expect(scopeLabels("openid email", resolveLocalization(undefined, "de"))).toStrictEqual(["Ihre Identität", "Ihre E-Mail-Adresse"]);
    });

    it("supports a locale only the app defines, filling gaps from English", () => {
        const resolved = resolveLocalization(undefined, "fr", { fr: { signIn: "Connexion" } });

        expect(resolved.signIn).toBe("Connexion");
        expect(resolved.signOut).toBe("Sign out");
    });
});
