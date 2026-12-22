import { useLunora, useMutation, usePaginatedQuery, useQuery } from "@lunora/react";
import type { ReactElement } from "react";
import { useEffect, useState } from "react";

import { api } from "../../lunora/_generated/api";
import type { Doc as Document_, Id } from "../../lunora/_generated/dataModel";

/**
 * One text field out of a `FormData`.
 *
 * `FormData.get` is typed `string | File | null`, so `String(form.get(name) ?? "")`
 * stringifies a `File` to `"[object File]"`. Narrowing yields `""` for anything
 * that is not text.
 */
const textField = (form: FormData, name: string): string => {
    const value = form.get(name);

    return typeof value === "string" ? value : "";
};

type Profile = Document_<"profiles">;

/** A tab counts as "here" if it checked in within this window… */
const PRESENCE_TTL_MS = 30_000;
/** …and every tab checks in at half that, so a live one is never briefly considered gone. */
const HEARTBEAT_MS = PRESENCE_TTL_MS / 2;

/** Messages per page: the newest page on open, and each "Load older" after it. */
const PAGE_SIZE = 50;

/** Non-secret correlation handle for this tab. Minted from Web Crypto, never `Math.random`. */
const newSessionId = (): string => globalThis.crypto.randomUUID();

interface ChannelProperties {
    channelId: string;
    displayName: string;
    profiles: Profile[];
    userId: string;
}

export const Channel = ({ channelId, displayName, profiles, userId }: ChannelProperties): ReactElement => {
    const client = useLunora();
    const [sessionId] = useState(newSessionId);
    const [search, setSearch] = useState("");
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Reading the clock during render is impure — it makes the same props
    // produce different output, which the React Compiler refuses to optimize
    // and which would disagree between a server render and its hydration. The
    // heartbeat below advances this instead, so the roster still ages out.
    const [now, setNow] = useState(() => Date.now());

    // Every read and write below pins `shardKey: channelId`, so it resolves to
    // this channel's Durable Object. Drop the shard key and the runtime has to
    // fan out across every channel.
    // No casts: `api.*` is generated, so these are already typed.
    //
    // Membership is answered by the channel's own shard, so it is the first thing
    // this component asks. Until it answers, or when the caller is not a member,
    // the channel's data queries are skipped: a non-member would only get FORBIDDEN.
    const access = useQuery(api.channels.membership, { channelId }, { shardKey: channelId });
    const isMember = access?.isMember === true;
    // Pages come back newest first; each "Load older" appends the page after the oldest one held.
    const {
        loadMore,
        results: newestFirst,
        status,
    } = usePaginatedQuery(api.messages.list, isMember ? { channelId } : "skip", { initialNumItems: PAGE_SIZE, shardKey: channelId });
    const hits = useQuery(api.messages.search, isMember ? { channelId, text: search } : "skip", { shardKey: channelId });
    const here = useQuery(api.presence.list, isMember ? { channelId } : "skip", { shardKey: channelId });
    const roster = useQuery(api.channels.members, isMember ? { channelId } : "skip", { shardKey: channelId });

    const { mutate: send } = useMutation(api.messages.send);
    const { mutate: heartbeat } = useMutation(api.presence.heartbeat);
    const { mutate: leave } = useMutation(api.presence.leave);
    const { mutate: join } = useMutation(api.channels.join);
    const { mutate: leaveChannel } = useMutation(api.channels.leave);

    useEffect(() => {
        if (!isMember) {
            return undefined;
        }

        // A beat or goodbye that lands after `channels.leave` is refused as FORBIDDEN before the
        // membership push stops this effect. The leave already removed the presence row, so the
        // refusal needs no handling beyond not surfacing as an unhandled rejection.
        const presence = (call: Promise<unknown>): void => {
            call.catch(() => undefined);
        };

        // The first heartbeat fires immediately, but `now` is NOT set here: seeding
        // it from `useState(() => Date.now())` keeps this effect free of a
        // synchronous `setState`, which forces a second render pass on mount.
        presence(heartbeat({ channelId, name: displayName, sessionId }, { shardKey: channelId }));

        const beat = (): void => {
            setNow(Date.now());
            presence(heartbeat({ channelId, name: displayName, sessionId }, { shardKey: channelId }));
        };

        const timer = globalThis.setInterval(beat, HEARTBEAT_MS);

        // `leave` says goodbye for the TAB, so it hangs off `pagehide` rather than
        // off this effect's cleanup.
        //
        // Cleanup runs on every re-run of the effect, not only when the tab goes
        // away — and under StrictMode React deliberately runs mount, cleanup, mount
        // back to back. Wired to cleanup, that issued heartbeat, leave, heartbeat as
        // three separate RPCs over `POST /_lunora/rpc`, which carries no ordering
        // guarantee between requests. Whenever the leave landed last it deleted the
        // row the second heartbeat had just written, and that member vanished from
        // the roster until the next beat 15 seconds later.
        //
        // That is what made the presence assertion in the team-chat e2e fail
        // intermittently, seeing 0 or 1 of 2 members while the messages those same
        // members had just exchanged rendered fine.
        //
        // On `pagehide` there is no remount to race. Switching channels no longer
        // sends an explicit goodbye and ages out of the old roster via
        // PRESENCE_TTL_MS instead — which is what that TTL is for, and why the
        // staleness cut already lives on the client.
        const goodbye = (): void => {
            presence(leave({ channelId, sessionId }, { shardKey: channelId }));
        };

        globalThis.addEventListener("pagehide", goodbye);

        return () => {
            globalThis.clearInterval(timer);
            globalThis.removeEventListener("pagehide", goodbye);
        };
    }, [channelId, displayName, heartbeat, isMember, leave, sessionId]);

    // No `useMemo`: the React Compiler memoizes this derivation already.
    const byUser = new Map(profiles.map((profile) => [profile.userId, profile.name]));
    const nameOf = (id: string): string => byUser.get(id) ?? "Unknown";

    /**
     * Resolve a download URL on demand — the query returns keys, not
     * time-varying URLs. The message id goes over the wire rather than the key:
     * the server reads the key off the row, so a caller cannot name an object.
     */
    const openAttachment = async (messageId: Id<"messages">): Promise<void> => {
        setError(null);

        try {
            const url = await client.action(api.messages.attachmentUrl, { messageId }, { shardKey: channelId });

            globalThis.open(url, "_blank", "noreferrer");
        } catch (error_: unknown) {
            setError(error_ instanceof Error ? error_.message : "could not open that attachment");
        }
    };

    /**
     * Upload straight to R2: the action mints a signed PUT, the browser sends
     * the bytes to storage, and only the resulting key travels through the
     * mutation. The Worker never handles the file.
     *
     * No `try` here on purpose: the submit handler below owns both the spinner
     * and the error, and the React Compiler cannot lower a `finally` (or a
     * `throw` inside a `try`) — a component containing one silently opts out of
     * optimization entirely.
     */
    const upload = async (file: File): Promise<{ key: string; name: string }> => {
        const { key, url } = await client.action(api.messages.requestAttachmentUpload, { channelId, contentType: file.type }, { shardKey: channelId });
        const response = await fetch(url, { body: file, headers: { "content-type": file.type }, method: "PUT" });

        if (!response.ok) {
            throw new Error(`upload failed with ${String(response.status)}`);
        }

        return { key, name: file.name };
    };

    const searching = search.trim() !== "";
    const shown = searching ? (hits ?? []) : newestFirst.toReversed();

    if (access !== undefined && !isMember) {
        return (
            <main className="channel">
                <header className="channel-header">
                    <h1>#{channelId}</h1>
                </header>
                <section className="join-panel">
                    <p className="muted">
                        You are not a member of #{channelId}. {access.memberCount} {access.memberCount === 1 ? "member" : "members"} so far.
                    </p>
                    {error && <p className="error">{error}</p>}
                    <button
                        className="primary"
                        onClick={() => {
                            setError(null);
                            join({ channelId }, { shardKey: channelId }).catch((error_: unknown) => {
                                setError(error_ instanceof Error ? error_.message : "could not join that channel");
                            });
                        }}
                        type="button"
                    >
                        Join #{channelId}
                    </button>
                </section>
            </main>
        );
    }

    // The TTL is applied here rather than in the query: a live query re-runs on
    // a poke, not on a clock, so a `Date.now()` filter server-side would sit
    // stale until somebody else wrote.
    const online = (here ?? []).filter((row) => row.lastSeen >= now - PRESENCE_TTL_MS);

    return (
        <main className="channel">
            <header className="channel-header">
                <h1>#{channelId}</h1>

                <input
                    aria-label="Search this channel"
                    onChange={(event) => {
                        setSearch(event.target.value);
                    }}
                    placeholder="Search"
                    type="search"
                    value={search}
                />

                {isMember && (
                    <span className="muted">
                        {access.memberCount} {access.memberCount === 1 ? "member" : "members"}
                    </span>
                )}

                {isMember && (
                    <button
                        className="link"
                        onClick={() => {
                            leaveChannel({ channelId }, { shardKey: channelId }).catch((error_: unknown) => {
                                setError(error_ instanceof Error ? error_.message : "could not leave that channel");
                            });
                        }}
                        type="button"
                    >
                        Leave
                    </button>
                )}

                <ul aria-label="Online now" className="presence">
                    {online.map((row) => (
                        <li key={row._id} title={row.name}>
                            {row.name.slice(0, 2).toUpperCase()}
                        </li>
                    ))}
                </ul>
            </header>

            {error && <p className="error">{error}</p>}

            <ol className="messages">
                {!searching && status === "CanLoadMore" && (
                    <li>
                        <button
                            className="link"
                            onClick={() => {
                                loadMore(PAGE_SIZE);
                            }}
                            type="button"
                        >
                            Load older messages
                        </button>
                    </li>
                )}

                {shown.map((message) => (
                    <li key={message._id}>
                        <strong>{nameOf(message.authorId)}</strong>
                        {message.authorId === userId && <span className="badge">you</span>}
                        <p>{message.content}</p>
                        {message.attachmentKey && (
                            <button
                                className="link"
                                onClick={() => {
                                    void openAttachment(message._id);
                                }}
                                type="button"
                            >
                                📎 {message.attachmentName ?? "attachment"}
                            </button>
                        )}
                    </li>
                ))}

                {shown.length === 0 && <li className="muted">{searching ? "No matches in this channel." : "Nothing here yet — say something."}</li>}
            </ol>

            {roster && (
                <ul aria-label="Members" className="roster">
                    {roster.map((member) => (
                        <li key={member.userId}>{nameOf(member.userId)}</li>
                    ))}
                </ul>
            )}

            <form
                className="composer"
                onSubmit={(event) => {
                    event.preventDefault();

                    const form = event.currentTarget;
                    const content = textField(new FormData(form), "content");
                    const picker = form.elements.namedItem("file") as HTMLInputElement;
                    const file = picker.files?.[0];

                    if (!content.trim() && !file) {
                        return;
                    }

                    setError(null);
                    setUploading(true);

                    // Same reason as the `upload` note above: the conditional and
                    // the optional chains live in their own function so the `try`
                    // body is a single call the compiler can lower.
                    const deliver = async (): Promise<void> => {
                        const attachment = file ? await upload(file) : null;

                        await send({ attachmentKey: attachment?.key, attachmentName: attachment?.name, channelId, content }, { shardKey: channelId });
                        form.reset();
                    };

                    void (async () => {
                        try {
                            await deliver();
                        } catch (error_: unknown) {
                            // An upload can fail (size cap, rejected type) and a
                            // send can be refused. Without this the promise
                            // rejects unhandled and the composer just sits there.
                            setError(error_ instanceof Error ? error_.message : "could not send that message");
                        }

                        // Deliberately after the catch rather than in a `finally`:
                        // the catch cannot throw, so both paths reach here.
                        setUploading(false);
                    })();
                }}
            >
                <input aria-label={`Message #${channelId}`} autoComplete="off" name="content" placeholder={`Message #${channelId}`} />
                <input aria-label="Attach a file" name="file" type="file" />
                <button className="primary" disabled={uploading} type="submit">
                    {uploading ? "Uploading…" : "Send"}
                </button>
            </form>
        </main>
    );
};
