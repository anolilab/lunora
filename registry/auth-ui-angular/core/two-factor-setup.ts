/**
 * Two-factor setup (security): enable 2FA (password → TOTP URI + backup codes),
 * verify the first code to activate, and disable. A bespoke multi-step controller
 * over {@link createStore}.
 */
import { hasPassword } from "./accounts";
import { isBrowser } from "./browser-location";
import type { ControllerContext } from "./config";
import { assertOk, mapAuthError } from "./map-error";
import { createStore } from "./store";
import type { Controller, FieldState, FlowStatus } from "./types";
import { required } from "./validators";

/**
 * Where the card belongs when no enrolment is under way.
 *
 * `ineligible` is an account without a password: enrolment asks for one, so
 * the card says so rather than vanishing. A security setting that is simply
 * absent reads as "this app doesn't support 2FA".
 */
type RestingStep = "enabled" | "loading" | "ineligible" | "start";

interface TwoFactorSetupState {
    backupCodes: ReadonlyArray<string>;
    code: FieldState;
    error?: string;
    password: FieldState;
    status: FlowStatus;

    /**
     * `loading` until the session says whether 2FA is already on; `start`
     * collects the password; `verify` shows the setup key; `enabled` is done.
     */
    step: RestingStep | "verify";
    /** The `otpauth://` URI to render as a QR code (verify step). */
    totpUri?: string;
}

interface TwoFactorSetupActions {
    disable: () => Promise<void>;
    enable: () => Promise<void>;
    reset: () => void;
    setCode: (value: string) => void;
    setPassword: (value: string) => void;
    verify: () => Promise<void>;
}

interface TwoFactorSetupOptions {
    /** Read the session on creation (default true). Off, the card starts at `start`. */
    autoLoad?: boolean;
}

type TwoFactorSetupController = Controller<TwoFactorSetupState, TwoFactorSetupActions>;

const emptyField = (): FieldState => {
    return { touched: false, value: "" };
};

const initialState = (step: RestingStep): TwoFactorSetupState => {
    return {
        backupCodes: [],
        code: emptyField(),
        password: emptyField(),
        status: "idle",
        step,
    };
};

const createTwoFactorSetupController = (context: ControllerContext, options: TwoFactorSetupOptions = {}): TwoFactorSetupController => {
    let restingStep: RestingStep = options.autoLoad === false ? "start" : "loading";
    const store = createStore<TwoFactorSetupState>(initialState(restingStep));

    /**
     * A read that failed says nothing about the account, so it is reported and
     * otherwise ignored: the card then opens on `start`, and the server refuses
     * what does not apply.
     */
    const read = async <T>(run: () => Promise<T>): Promise<T | undefined> => {
        try {
            return await run();
        } catch (error) {
            context.onError?.(error);

            return undefined;
        }
    };

    const load = async (): Promise<void> => {
        const [enrolled, passwordless] = await Promise.all([
            read(async () => assertOk(await context.authClient.getSession()).data?.user?.twoFactorEnabled === true),
            read(async () => !hasPassword(assertOk(await context.authClient.listAccounts()).data ?? [])),
        ]);

        // `verify` or `disable` succeeded meanwhile, and knows better than a
        // read that started before it.
        if (restingStep !== "loading") {
            return;
        }

        if (enrolled === true) {
            restingStep = "enabled";
        } else {
            restingStep = passwordless === true ? "ineligible" : "start";
        }

        if (store.get().step === "loading") {
            store.update({ password: emptyField(), step: restingStep });
        }
    };

    const fail = (error: unknown, fallback: string): void => {
        context.onError?.(error);
        store.update({ error: mapAuthError(error, context.localization, fallback), status: "error" });
    };

    const enable = async (): Promise<void> => {
        const state = store.get();
        const error = required(state.password.value, context.localization.passwordRequired);

        if (error) {
            store.update({ password: { ...state.password, error, touched: true }, status: "error" });

            return;
        }

        store.update({ error: undefined, password: { ...state.password, error: undefined }, status: "submitting" });

        try {
            const { data } = assertOk(await context.authClient.twoFactor.enable({ password: state.password.value }));

            // `password: emptyField()`: the password was typed to *enable*. Kept
            // in state it would pre-satisfy the disable form's password gate —
            // "Disable 2FA" one click after enrolling, with no re-authentication.
            store.update({ backupCodes: data?.backupCodes ?? [], password: emptyField(), status: "idle", step: "verify", totpUri: data?.totpURI });
        } catch (error_) {
            fail(error_, context.localization.genericError);
        }
    };

    const verify = async (): Promise<void> => {
        const state = store.get();
        const error = required(state.code.value, context.localization.otpRequired);

        if (error) {
            store.update({ code: { ...state.code, error, touched: true }, status: "error" });

            return;
        }

        store.update({ code: { ...state.code, error: undefined }, error: undefined, status: "submitting" });

        try {
            assertOk(await context.authClient.twoFactor.verifyTotp({ code: state.code.value.trim() }));
            // The code is spent and the TOTP secret has served its purpose once
            // verified — neither belongs in live state (or a bound DOM input)
            // afterwards. `backupCodes` stay: the user still has to save them.
            restingStep = "enabled";
            store.update({ code: emptyField(), status: "success", step: restingStep, totpUri: undefined });
        } catch (error_) {
            fail(error_, context.localization.twoFactorFailed);
        }
    };

    const disable = async (): Promise<void> => {
        const state = store.get();
        const error = required(state.password.value, context.localization.passwordRequired);

        if (error) {
            store.update({ password: { ...state.password, error, touched: true }, status: "error" });

            return;
        }

        store.update({ error: undefined, status: "submitting" });

        try {
            assertOk(await context.authClient.twoFactor.disable({ password: state.password.value }));
            restingStep = "start";
            store.set(initialState(restingStep));
        } catch (error_) {
            fail(error_, context.localization.genericError);
        }
    };

    // Off the browser there is no session to read: the server renders `loading`,
    // which is also what the hydrating client paints first.
    if (options.autoLoad !== false && isBrowser()) {
        void load();
    }

    return {
        actions: {
            disable,
            enable,
            reset: () => {
                store.set(initialState(restingStep));
            },
            setCode: (value: string) => {
                store.update({ code: { ...store.get().code, value }, error: undefined, status: "idle" });
            },
            setPassword: (value: string) => {
                store.update({ error: undefined, password: { ...store.get().password, value }, status: "idle" });
            },
            verify,
        },
        destroy: store.clear,
        getState: store.get,
        subscribe: store.subscribe,
    };
};

/**
 * The shared secret out of an `otpauth://` URI.
 *
 * Scanning the QR is the happy path, but a desktop authenticator, a hardware
 * token, or anyone whose camera won't focus needs the key itself — and the URI
 * is not it: pasting the whole `otpauth://…` string into most apps fails.
 */
const totpSecret = (totpUri?: string): string | undefined => {
    if (totpUri === undefined || totpUri === "") {
        return undefined;
    }

    const query = totpUri.slice(totpUri.indexOf("?") + 1);
    const secret = new URLSearchParams(query).get("secret");

    return secret === null || secret === "" ? undefined : secret;
};

export type { TwoFactorSetupActions, TwoFactorSetupController, TwoFactorSetupOptions, TwoFactorSetupState };
export { createTwoFactorSetupController, totpSecret };
