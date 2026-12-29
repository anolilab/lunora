/**
 * Avatar upload: turn a picked `File` into the URL `user.image` stores.
 *
 * better-auth has no opinion about where the bytes live — `image` is a string
 * column — so this package doesn't either. The app supplies
 * `avatar.upload` (R2 via `@lunora/storage`, an S3 signed PUT, anything), and
 * this is the bit around it that every port would otherwise re-implement: size
 * check, type check, upload, save, error mapping.
 *
 * Without an `upload` handler the profile card falls back to a URL field, so
 * this whole path is opt-in.
 */
import type { ControllerContext } from "./config";
import { assertOk, mapAuthError } from "./map-error";
import { createStore } from "./store";
import type { Controller, FlowStatus } from "./types";

/** Image types worth accepting from a file picker. */
const ACCEPTED_TYPES = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);

/** The `accept` attribute for the file input, kept in sync with {@link ACCEPTED_TYPES}. */
const ACCEPT_ATTRIBUTE = [...ACCEPTED_TYPES].join(",");

interface AvatarUploadState {
    error?: string;
    /** The stored URL after a successful upload, so the view can show it at once. */
    imageUrl?: string;
    status: FlowStatus;
}

interface AvatarUploadActions {
    /** Clear the avatar entirely. */
    remove: () => Promise<void>;
    upload: (file: File) => Promise<void>;
}

type AvatarUploadController = Controller<AvatarUploadState, AvatarUploadActions>;

/** Human-readable size for the too-big message, in whole MB. */
const megabytes = (bytes: number): string => `${String(Math.round((bytes / (1024 * 1024)) * 10) / 10)} MB`;

/** One byte run a signature requires at a given offset into the file. */
interface MagicRun {
    bytes: ReadonlyArray<number>;
    offset: number;
}

/**
 * Magic-number signatures for the {@link ACCEPTED_TYPES} formats. Most formats
 * are one contiguous run at offset 0; WebP and AVIF need two non-contiguous
 * runs (a container header, then a fixed marker further in), so a signature is
 * a list of runs that must ALL match — never just the first, or a signature
 * would accept any RIFF-family file (WAV, AVI, …) as WebP.
 */
const MAGIC_SIGNATURES: ReadonlyArray<ReadonlyArray<MagicRun>> = [
    [{ bytes: [0x89, 0x50, 0x4e, 0x47], offset: 0 }], // PNG
    [{ bytes: [0xff, 0xd8, 0xff], offset: 0 }], // JPEG
    [{ bytes: [0x47, 0x49, 0x46, 0x38], offset: 0 }], // GIF ("GIF8")
    [
        { bytes: [0x52, 0x49, 0x46, 0x46], offset: 0 }, // "RIFF"…
        { bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 }, // …"WEBP" at byte 8
    ],
    [
        { bytes: [0x66, 0x74, 0x79, 0x70], offset: 4 }, // "ftyp" after the box-size prefix…
        { bytes: [0x61, 0x76, 0x69], offset: 8 }, // …"avi" brand at byte 8 (covers both "avif" and "avis")
    ],
];

/**
 * Sniffs a file's magic number for when `file.type` is empty (some drag-and-drop
 * and camera-roll files), so an empty type never lets arbitrary bytes through.
 *
 * Only a client-side courtesy: the server must re-validate every upload.
 */
const sniffImageType = async (file: File): Promise<boolean> => {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const runMatches = (run: MagicRun): boolean => run.bytes.every((byte, index) => header[run.offset + index] === byte);

    return MAGIC_SIGNATURES.some((signature) => signature.every((run) => runMatches(run)));
};

/**
 * Whether a picked file passes the client-side image check: accept-list when the
 * browser reports a type, magic-byte sniff when it doesn't.
 */
const isAcceptedImage = async (file: File): Promise<boolean> => (file.type === "" ? sniffImageType(file) : ACCEPTED_TYPES.has(file.type));

/** An error to show for the picked file, or the app's uploader when the file can be sent to it. */
const checkImageUpload = async (context: ControllerContext, file: File): Promise<{ error: string } | { upload: (file: File) => Promise<string> }> => {
    const { upload } = context.avatar;

    if (upload === undefined) {
        return { error: context.localization.avatarNoUploader };
    }

    const maxSize = context.avatar.maxSize ?? Number.POSITIVE_INFINITY;

    // Check before uploading, not after: the point of a client-side cap is to not
    // spend the user's bandwidth discovering it.
    if (file.size > maxSize) {
        return { error: `${context.localization.avatarTooLarge} (${megabytes(maxSize)})` };
    }

    if (!(await isAcceptedImage(file))) {
        return { error: context.localization.avatarWrongType };
    }

    return { upload };
};

const createAvatarUploadController = (context: ControllerContext, options: { initialImage?: string } = {}): AvatarUploadController => {
    const store = createStore<AvatarUploadState>({ imageUrl: options.initialImage, status: "idle" });

    const save = async (image: string | undefined, successStatus: FlowStatus): Promise<void> => {
        assertOk(await context.authClient.updateUser({ image }));
        store.update({ imageUrl: image, status: successStatus });
        context.onSessionChange?.();
    };

    return {
        actions: {
            remove: async () => {
                if (store.get().status === "submitting") {
                    return;
                }

                store.update({ error: undefined, status: "submitting" });

                try {
                    await save(undefined, "success");
                } catch (error) {
                    context.onError?.(error);
                    store.update({ error: mapAuthError(error, context.localization, context.localization.genericError), status: "error" });
                }
            },
            upload: async (file: File) => {
                const checked = await checkImageUpload(context, file);

                if ("error" in checked) {
                    store.update({ error: checked.error, status: "error" });

                    return;
                }

                if (store.get().status === "submitting") {
                    return;
                }

                store.update({ error: undefined, status: "submitting" });

                try {
                    await save(await checked.upload(file), "success");
                } catch (error) {
                    context.onError?.(error);
                    store.update({ error: mapAuthError(error, context.localization, context.localization.avatarUploadFailed), status: "error" });
                }
            },
        },
        destroy: store.clear,
        getState: store.get,
        subscribe: store.subscribe,
    };
};

export type { AvatarUploadActions, AvatarUploadController, AvatarUploadState };
export { ACCEPT_ATTRIBUTE, ACCEPTED_TYPES, checkImageUpload, createAvatarUploadController };
