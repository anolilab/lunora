/**
 * Organization logo upload, the org-side counterpart to `avatar.ts`. The app's
 * `avatar.upload` stores the bytes; without it the URL field in
 * `<OrganizationSettingsCard>` is the fallback and this card doesn't render.
 *
 * A separate controller because the save call differs: `organization.update`
 * against a specific org, not `updateUser`.
 */
import { checkImageUpload } from "./avatar";
import type { ControllerContext } from "./config";
import { assertOk, mapAuthError } from "./map-error";
import { createStore } from "./store";
import type { Controller, FlowStatus } from "./types";

interface LogoUploadState {
    error?: string;
    /** The stored URL after a successful upload, so the view can show it at once. */
    logoUrl?: string;
    status: FlowStatus;
}

interface LogoUploadActions {
    remove: () => Promise<void>;
    upload: (file: File) => Promise<void>;
}

type LogoUploadController = Controller<LogoUploadState, LogoUploadActions>;

interface LogoUploadOptions {
    initialLogo?: string;
    /** Defaults to the active organization. */
    organizationId?: string;
}

const createOrganizationLogoController = (context: ControllerContext, options: LogoUploadOptions = {}): LogoUploadController => {
    const store = createStore<LogoUploadState>({ logoUrl: options.initialLogo, status: "idle" });

    const save = async (logo: string | undefined): Promise<void> => {
        assertOk(await context.authClient.organization.update({ data: { logo }, organizationId: options.organizationId }));
        store.update({ logoUrl: logo, status: "success" });
    };

    const guard = async (run: () => Promise<void>, fallback: string): Promise<void> => {
        if (store.get().status === "submitting") {
            return;
        }

        store.update({ error: undefined, status: "submitting" });

        try {
            await run();
        } catch (error) {
            context.onError?.(error);
            store.update({ error: mapAuthError(error, context.localization, fallback), status: "error" });
        }
    };

    return {
        actions: {
            remove: () => guard(async () => save(undefined), context.localization.genericError),
            upload: async (file: File) => {
                const checked = await checkImageUpload(context, file);

                if ("error" in checked) {
                    store.update({ error: checked.error, status: "error" });

                    return;
                }

                await guard(async () => save(await checked.upload(file)), context.localization.avatarUploadFailed);
            },
        },
        destroy: store.clear,
        getState: store.get,
        subscribe: store.subscribe,
    };
};

export type { LogoUploadActions, LogoUploadController, LogoUploadOptions, LogoUploadState };
export { createOrganizationLogoController };
