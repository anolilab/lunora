/**
 * `parseInboundEmail()` — a runtime-agnostic RFC 822 parser for inbound mail.
 *
 * The host (a Cloudflare Email Worker's `email(message, env, ctx)` entry) reads
 * the raw bytes off `message.raw` and hands them here; this module never imports
 * `cloudflare:email`, so it stays unit-testable in plain Node. Parsing is
 * delegated to `postal-mime` — a pure-JS, workerd-compatible MIME parser — and
 * the result is normalised to a small, typed `InboundEmail` shape.
 *
 * Every parsed header value that we surface in the normalised shape is run
 * through `assertSafeHeaderValue` (the same CR/LF guard the outbound transports
 * use) so a crafted inbound header can't smuggle line terminators into a value a
 * downstream handler might echo back into an outbound message.
 */
import PostalMime from "postal-mime";

import { assertSafeHeaderValue } from "../address";

/** A raw RFC 822 message as accepted by the parser. */
type RawInboundEmail = ArrayBuffer | ReadableStream<Uint8Array> | string | Uint8Array;

/** Options for {@link parseInboundEmail}. */
interface ParseInboundEmailOptions {
    /**
     * The `authserv-id`s of the receiving host whose `Authentication-Results`
     * verdicts are believed, compared case-insensitively. Default
     * `["mx.cloudflare.net"]`, the id Cloudflare Email Routing stamps. A topmost
     * header with any other id, or with none (Exchange Online writes none), yields
     * empty verdict lists ("unknown"), and an empty list trusts no header at all.
     * A host receiving mail anywhere else names its own MX here.
     */
    trustedAuthservIds?: ReadonlyArray<string>;
}

/** One parsed attachment. `content` is preserved as the parser decoded it. */
interface InboundAttachment {
    /** Raw attachment content (base64 string or binary buffer, per `encoding`). */
    content: ArrayBuffer | string | Uint8Array;
    /** `Content-Disposition` (`"attachment"`/`"inline"`), or `null` when absent. */
    disposition: "attachment" | "inline" | null;
    /** How `content` is encoded, when the parser reported it. */
    encoding?: "base64" | "utf8";
    /** Filename, or `null` when the part declared none. */
    filename: string | null;
    /** Declared MIME type (e.g. `image/png`). */
    mimeType: string;
    /** Binary content dropped because the forwarded envelope exceeded the attachment byte budget. */
    truncated?: boolean;
}

/** One reported `method=result [ptype.property=value]` clause of an `Authentication-Results` header. */
interface InboundAuthResult {
    /**
     * The identifier the result is about, lowercased — DKIM's signing domain
     * (`header.d=`), SPF's envelope `MAIL FROM` domain (`smtp.mailfrom=`, local
     * part dropped) or DMARC's `header.from=`. `null` when the clause reported
     * none, in which case it cannot be aligned and vouches for nothing.
     */
    domain: string | null;
    /** The result token, lowercased (`"pass"`, `"fail"`, `"none"`, …). */
    result: string;
}

/**
 * Sender-authentication verdicts pulled from the `Authentication-Results` header
 * the receiving MX (e.g. Cloudflare Email Routing) stamped on the message.
 *
 * SECURITY: Cloudflare Email Routing authenticates only the *recipient* domain,
 * **not** the sender. The envelope `from` and message content are trivially
 * spoofable, so a downstream handler MUST NOT make trust/authorization decisions
 * on `email.from` alone — gate on these verdicts (or your own policy) instead.
 * Verdicts are best-effort: when the topmost `Authentication-Results` header is
 * missing or its `authserv-id` is not trusted, every list is empty ("unknown").
 *
 * Each method holds a LIST, because RFC 8601 lets one header report the same
 * method more than once and real mail does. An ESP-relayed message carries two
 * DKIM signatures — the relay's and the author domain's — and the MX stamps a
 * clause per signature in whatever order it verified them. Keeping only the
 * first threw the aligned one away whenever it was not the one that happened to
 * come first, and the message was rejected as unauthenticated. A consumer
 * therefore asks "does ANY reported clause pass and align?", not "did the first
 * one?".
 *
 * SECURITY: a bare `"pass"` is NOT proof the `From` header is genuine. SPF
 * authenticates the envelope `MAIL FROM` domain and DKIM the signing domain
 * (`d=`), and an attacker controls both — `spf=pass smtp.mailfrom=evil.example;
 * dkim=pass header.d=evil.example` is routine for a message whose `From` says
 * `ceo@victim.example`. Each verdict therefore carries the identifier it is
 * about ({@link InboundAuthResult.domain}): an SPF or DKIM pass only vouches for
 * `from` when that domain equals the `From` address's domain (RFC 7489 strict
 * alignment). Only a DMARC pass already checked alignment for you. A pass with
 * no identifier reported cannot be aligned and must be treated as
 * unauthenticated.
 *
 * SECURITY: verdicts are read from the **first/topmost** `Authentication-Results`
 * header in document order, and only when its `authserv-id` is one the host
 * trusts (`trustedAuthservIds`, default the Cloudflare Email Routing MX). The
 * receiving MX prepends its own genuine header per RFC 8601, so the topmost
 * occurrence is the trustworthy one; any lower occurrences (which an untrusted
 * sender can inject into the raw message) are ignored. When the receiving host
 * stamps no header, the topmost one is the sender's own, and its `authserv-id`
 * is what tells it apart — unless the sender wrote the trusted id too, which
 * only a host that always stamps its own header (or strips inbound ones that
 * claim its id, RFC 8601 §5) rules out.
 */
interface InboundAuthentication {
    /** Every DKIM clause the header reported, in header order; empty when the method was not reported. */
    dkim: InboundAuthResult[];
    /** Every DMARC clause the header reported, in header order; empty when the method was not reported. */
    dmarc: InboundAuthResult[];
    /** Every SPF clause the header reported, in header order; empty when the method was not reported. */
    spf: InboundAuthResult[];
}

/** Normalised, transport-agnostic view of a received message. */
interface InboundEmail {
    /** Decoded attachments (empty array when none). */
    attachments: InboundAttachment[];

    /**
     * Sender-authentication verdicts (DKIM/SPF/DMARC) and the domain each is
     * about, parsed from the receiving MX's **first/topmost**
     * `Authentication-Results` header when its `authserv-id` is trusted. SECURITY: see
     * {@link InboundAuthentication} — `from` is spoofable, and an SPF/DKIM pass
     * vouches for it only when that clause's `domain` equals the `From` domain (a
     * DMARC pass checked that already). Reading the raw `headers["authentication-results"]`
     * map instead exposes last-wins (a lower, potentially attacker-injected)
     * value — trust `authentication`, not the raw map.
     */
    authentication: InboundAuthentication;
    /** Sender mailbox (`from`), CR/LF-checked. Empty string when the message omitted it. SECURITY: spoofable — do not trust for authorization. */
    from: string;
    /** Flattened `key → value` of the parsed headers (lowercase keys), each value CR/LF-checked. */
    headers: Record<string, string>;
    /** HTML body, when present. */
    html?: string;
    /** `In-Reply-To` header (threading), CR/LF-checked. */
    inReplyTo?: string;
    /** `Message-ID` of this message, CR/LF-checked. */
    messageId?: string;
    /** `References` header (threading), CR/LF-checked. */
    references?: string;
    /** Subject line, CR/LF-checked. */
    subject?: string;
    /** Plain-text body, when present. */
    text?: string;
    /** Recipient mailboxes (`to`), each CR/LF-checked. */
    to: string[];
}

/** CR/LF-guard a value and return it; `undefined` passes through untouched. */
const safe = (label: string, value: string | undefined): string | undefined => {
    if (value === undefined) {
        return undefined;
    }

    assertSafeHeaderValue(`inbound ${label}`, value);

    return value;
};

// postal-mime passes any disposition token through; RFC 2183 §2.8 treats an
// unrecognised type as `attachment`.
const normalizeDisposition = (disposition: string | null): InboundAttachment["disposition"] => {
    if (disposition === null) {
        return disposition;
    }

    return disposition === "inline" ? "inline" : "attachment";
};

/** Render a parser `Address` (mailbox or group) as a single `name <addr>` string. */
const formatAddress = (entry: { address?: string; group?: { address?: string; name?: string }[]; name?: string }): string => {
    if (entry.address !== undefined && entry.address !== "") {
        return entry.name ? `${entry.name} <${entry.address}>` : entry.address;
    }

    // RFC 5322 group syntax (`Team: a@x, b@x;`) — flatten the members.
    if (entry.group) {
        return entry.group
            .map((member) => member.address ?? "")
            .filter((address) => address !== "")
            .join(", ");
    }

    return entry.name ?? "";
};

/**
 * A quoted-string and a CFWS comment. Both honour `\` quoted-pairs (a lone `\` at
 * the very end included) and both accept an unterminated run (`|$`), so every
 * opening `"` or `(` starts a match. The comment's close is captured, empty when
 * it ran to the end.
 *
 * SECURITY: a quoted-string inside a comment is read as a unit, although RFC 5322
 * makes a `"` literal there. MXes echo the envelope sender into a comment
 * (`(mx.example: domain of <sender> designates …)`) without escaping a `)` in a
 * quoted local part, so `"a)smtp.mailfrom=victim.example b"@evil.example` closed
 * the comment early and stood the rest of the sender's text in the clause as a
 * pair the MX never wrote. A genuine comment with an unbalanced quote now runs to
 * the end of the header, which only loses clauses.
 */
const QUOTED_PAIR = String.raw`\\(?:[\s\S]|$)`;
const QUOTED_STRING = String.raw`"(?:[^"\\]|${QUOTED_PAIR})*(?:"|$)`;
const COMMENT = String.raw`\((?:[^()"\\]|${QUOTED_PAIR}|${QUOTED_STRING})*(\)|$)`;

/**
 * A comment or a quoted-string, whichever opens first — matched in ONE
 * left-to-right scan by {@link neutralizeClauseSeparators}.
 */
const CFWS_OR_QUOTED_STRING = new RegExp(`${QUOTED_STRING}|${COMMENT}`, "g");

/**
 * Blind the clause splitter to every `;` that is not a clause separator.
 *
 * SECURITY: a `;` inside a **quoted-string** belongs to a value, not to the
 * grammar. RFC 8601 lets a property value be a quoted-string and RFC 5321 lets a
 * local part be quoted, so the receiving MX echoes sender-chosen bytes —
 * semicolons included — into `smtp.mailfrom=` verbatim. Splitting there
 * manufactures a whole extra clause the MX never asserted: a crafted `MAIL FROM`
 * of `"x;spf=pass smtp.mailfrom=root@victim.example"@evil.example` turns one
 * `spf=fail` into a `fail` plus a `pass` that vouches for the forged `From`
 * domain, and a consumer asking "does ANY clause pass and align?" then accepts a
 * message that authenticated nothing.
 *
 * A quoted-string's `;` and `=` become spaces. The `=` is a second layer behind
 * {@link RESINFO}, which already consumes a quoted-string whole: with CFWS legal
 * around the `ptype.property` dot, a quoted local part of
 * `"x header . d = victim.example"` is otherwise one lexing slip away from a
 * `header.d` the MX never wrote.
 *
 * A comment leaves nothing behind, not even a space. As a space, a comment glued
 * inside a value the MX echoed unquoted (`x(c)smtp.mailfrom=…`) would split that
 * value in two and expose its tail as a property. A genuine but unspaced
 * `pass(c)header.from` therefore reads as garbage and fails closed.
 *
 * ONE scan, not two passes: parens inside a quoted-string are literal, so
 * stripping either kind first can unbalance the other and re-expose the `;` it was
 * about to protect. Whichever token opens first wins.
 *
 * An unterminated comment or quote runs to the end of the header. That swallows
 * any clause after it, which is the safe direction: clauses are LOST, never
 * manufactured, and this only happens on a header no conformant MX emits. It must
 * not shorten the value it opens in, though: `x@victim.example(@evil.example`
 * would otherwise read as victim.example. So an unterminated comment leaves a lone
 * `"` behind, and a value with a quote in its domain reports none
 * ({@link valueDomain}), as one cut by an unterminated quote already does.
 */
const neutralizeClauseSeparators = (authResults: string): string =>
    authResults.replaceAll(CFWS_OR_QUOTED_STRING, (token: string, commentClose: string | undefined) => {
        if (token.startsWith('"')) {
            return token.replaceAll(/[;=]/gu, " ");
        }

        return commentClose === "" ? '"' : "";
    });

/**
 * A `pvalue` as it stands in a clause: one whitespace-free run of plain characters
 * and quoted-strings, so a quoted local part followed by `@domain` stays one value.
 */
const PVALUE = String.raw`(?:${QUOTED_STRING}|[^\s"])+`;

/**
 * One `resinfo` per match: either a `name[.name] = pvalue` pair — CFWS around the
 * dot and the `=` is legal (RFC 8601) — or, failing that, one whole run of text
 * skipped as a unit. A match ends only where a run does (at whitespace or the end)
 * and every non-space character can start one, so the global scan never resumes
 * inside a run. No leading `\s*`: a match attempt at a space fails at once, where
 * one that first swallowed the run would rescan a long whitespace run from every
 * position of it.
 *
 * SECURITY: every match consumes its value whole, so nothing inside a value can be
 * read as a property. A receiving MX that echoes a sender-chosen HELO unquoted
 * (`smtp.helo=x.smtp.mailfrom=victim.example`) otherwise plants an identifier the
 * MX never asserted, and an SPF pass for the attacker's own envelope domain then
 * vouches for a forged `From`.
 */
const RESINFO = new RegExp(String.raw`([\w-]+)(?:\s*\.\s*([\w-]+))?\s*=\s*(${PVALUE})|${PVALUE}`, "g");

/**
 * The value of a clause's `ptype.property` pair, `undefined` when it reports none
 * — or more than one.
 *
 * SECURITY: no MX writes a property twice in one clause, but a planted copy makes
 * two, because the MX still writes its own. An MX comment that echoes an envelope
 * sender with a paren in it (`(… domain of x)smtp.mailfrom=victim.example(y@… …)`)
 * ends early or not at all, and the sender's text then stands in the clause as a
 * pair the MX never wrote, ahead of the genuine one.
 */
const propertyValue = (resinfo: string, property: string): string | undefined => {
    const values = [...resinfo.matchAll(RESINFO)]
        .filter((match) => match[1] !== undefined && match[2] !== undefined && `${match[1]}.${match[2]}`.toLowerCase() === property)
        .map((match) => match[3]);

    return values.length === 1 ? values[0] : undefined;
};

const QUOTED_STRINGS = new RegExp(QUOTED_STRING, "g");

/**
 * The domain a property value names: what follows its last `@` outside any
 * quoted-string, lowercased — `undefined` when that is empty or still touches a
 * quoted-string (a wholly quoted value, an unterminated quote, a quote inside the
 * domain).
 *
 * SECURITY: a quoted local part is sender text. `"x@victim.example"@evil.example`
 * is an envelope sender at evil.example, and an SPF pass for it says nothing about
 * victim.example; reading the domain from inside the quotes handed the sender the
 * identifier a forged `From` then aligned with. Each quoted-string collapses to a
 * lone `"`, never to nothing, so the text around one cannot join into a new name.
 */
const valueDomain = (value: string): string | undefined => {
    const unquoted = value.replaceAll(QUOTED_STRINGS, '"');
    const domain = unquoted.slice(unquoted.lastIndexOf("@") + 1);

    return domain === "" || domain.includes('"') ? undefined : domain.toLowerCase();
};

/**
 * Pull EVERY one of a method's `method=result [ptype.property=value …]` clauses
 * out of an `Authentication-Results` header value (RFC 8601: clauses are
 * `;`-separated, the first being the `authserv-id`). Each entry carries the
 * lowercased result and the domain of the named property (see
 * {@link valueDomain}, so `smtp.mailfrom` may be a full address), the domain
 * `null` when the clause reported none.
 *
 * All of them, not the first: one header may report a method repeatedly — an
 * ESP-relayed message is DKIM-signed twice — and the aligned clause is not
 * reliably the first one. Case-insensitive; comments and quoted-strings are
 * neutralised first (see {@link neutralizeClauseSeparators}) so a `;` inside
 * either cannot split a clause, and the clause's properties are then tokenised
 * pair by pair (see {@link RESINFO}).
 */
const authVerdicts = (authResults: string, method: string, property: string): InboundAuthResult[] => {
    // `method` may carry a version (`dkim/1=pass`) and CFWS around its `=` — RFC
    // 8601 permits both, and a clause written either way reported nothing at all,
    // so a fully authenticated message read as unauthenticated.
    const clauses = neutralizeClauseSeparators(authResults).matchAll(new RegExp(String.raw`(?:^|;)\s*${method}\s*(?:/\s*\d+\s*)?=\s*([a-z]+)([^;]*)`, "gi"));

    return [...clauses].map((clause) => {
        const value = propertyValue(clause[2] ?? "", property);

        return {
            // eslint-disable-next-line unicorn/no-null -- documented "property not reported" sentinel
            domain: (value === undefined ? undefined : valueDomain(value)) ?? null,
            result: (clause[1] ?? "").toLowerCase(),
        };
    });
};

/** The `authserv-id` Cloudflare Email Routing stamps on the header it prepends. */
const DEFAULT_TRUSTED_AUTHSERV_IDS: ReadonlyArray<string> = ["mx.cloudflare.net"];

/**
 * The header's leading `authserv-id [authres-version]`, comments dropped. The id
 * must be the whole first token, alone or followed only by a version, so neither
 * `mx.cloudflare.net.attacker.example` nor `attacker.example mx.cloudflare.net`
 * reads as `mx.cloudflare.net`.
 */
const AUTHSERV_ID = /^\s*([^\s;]+)(?:\s+\d+)?\s*(?:;|$)/u;

/** The header's `authserv-id`, lowercased; `undefined` when it does not lead with one. */
const authServId = (authResults: string): string | undefined => AUTHSERV_ID.exec(neutralizeClauseSeparators(authResults))?.[1]?.toLowerCase();

/**
 * Parse the receiving MX's `Authentication-Results` header into the DKIM/SPF/DMARC
 * clauses it reported, each with the identifier it is about. Returns empty lists
 * ("unknown") when the header is absent or its `authserv-id` is not trusted.
 */
const parseAuthentication = (authResults: string | undefined, trustedAuthservIds: ReadonlyArray<string>): InboundAuthentication => {
    const id = authResults === undefined ? undefined : authServId(authResults);

    if (authResults === undefined || id === undefined || !trustedAuthservIds.some((trusted) => trusted.toLowerCase() === id)) {
        return { dkim: [], dmarc: [], spf: [] };
    }

    return {
        dkim: authVerdicts(authResults, "dkim", "header.d"),
        dmarc: authVerdicts(authResults, "dmarc", "header.from"),
        spf: authVerdicts(authResults, "spf", "smtp.mailfrom"),
    };
};

/**
 * Parse a raw RFC 822 message into a normalised {@link InboundEmail}. Accepts the
 * shapes a Cloudflare Email Worker can hand off — `ReadableStream`, `ArrayBuffer`,
 * `Uint8Array`, or a decoded string.
 */
const parseInboundEmail = async (raw: RawInboundEmail, options: ParseInboundEmailOptions = {}): Promise<InboundEmail> => {
    const parsed = await PostalMime.parse(raw);

    const headers: Record<string, string> = {};

    for (const header of parsed.headers) {
        // Last-wins on duplicate keys (documented generic contract of the flattened
        // `headers` map); values are CR/LF-checked before surfacing.
        assertSafeHeaderValue(`inbound header \`${header.key}\``, header.value);
        headers[header.key] = header.value;
    }

    // SECURITY: source the sender-auth verdicts from the FIRST/topmost
    // `Authentication-Results` header (document order), NOT the last-wins
    // flattened `headers` map. The receiving MX prepends its own genuine header
    // per RFC 8601, so the topmost occurrence is the trustworthy one; a lower
    // occurrence injected by an untrusted sender must not override it, and a
    // topmost one whose `authserv-id` is not trusted is not skipped past either —
    // it is read as "unknown" (see {@link parseAuthentication}). postal-mime
    // lowercases every header key, so the literal comparison is correct. The value
    // is already CR/LF-checked by the loop above.
    const topmostAuthResults = parsed.headers.find((header) => header.key === "authentication-results")?.value;

    const to = (parsed.to ?? []).map((entry) => {
        const formatted = formatAddress(entry);

        assertSafeHeaderValue("inbound to", formatted);

        return formatted;
    });

    const from = parsed.from ? formatAddress(parsed.from) : "";

    assertSafeHeaderValue("inbound from", from);

    const attachments: InboundAttachment[] = parsed.attachments.map((attachment) => {
        return {
            content: attachment.content,
            disposition: normalizeDisposition(attachment.disposition),
            ...(attachment.encoding === undefined ? {} : { encoding: attachment.encoding }),
            filename: attachment.filename,
            mimeType: attachment.mimeType,
        };
    });

    return {
        attachments,
        authentication: parseAuthentication(topmostAuthResults, options.trustedAuthservIds ?? DEFAULT_TRUSTED_AUTHSERV_IDS),
        from,
        headers,
        ...(parsed.html === undefined ? {} : { html: parsed.html }),
        ...(safe("inReplyTo", parsed.inReplyTo) === undefined ? {} : { inReplyTo: parsed.inReplyTo }),
        ...(safe("messageId", parsed.messageId) === undefined ? {} : { messageId: parsed.messageId }),
        ...(safe("references", parsed.references) === undefined ? {} : { references: parsed.references }),
        ...(safe("subject", parsed.subject) === undefined ? {} : { subject: parsed.subject }),
        ...(parsed.text === undefined ? {} : { text: parsed.text }),
        to,
    };
};

/**
 * The angle-bracketed mailbox in a rendered `from` string. {@link formatAddress}
 * puts the mailbox LAST (`name <address>`), so anchoring at the end stops a
 * display name that itself contains `<ceo@victim.example>` standing in for it.
 */
const FROM_MAILBOX = /<([^<>]*)>$/;

/**
 * Domain of the `From` mailbox (`Name <local@domain>` or a bare address),
 * lowercased. `undefined` when there is no single mailbox to align against — an
 * empty `From`, or an RFC 5322 group the parser flattened to a comma list — so
 * the caller fails closed.
 */
const fromDomain = (from: string): string | undefined => {
    const address = FROM_MAILBOX.exec(from)?.[1] ?? from;
    const at = address.indexOf("@");

    if (at === -1 || at !== address.lastIndexOf("@")) {
        return undefined;
    }

    return address
        .slice(at + 1)
        .trim()
        .toLowerCase();
};

/**
 * THE inbound sender-authentication gate: does the receiving MX vouch for this
 * message's `From` domain? Pass it as the `verify` hook of
 * `createInboundEmailHandler` (or call it from your own) — it is one exported
 * helper precisely so the insecure variants cannot be hand-rolled again.
 *
 * True when ANY reported DMARC, SPF or DKIM clause both **passes** and names a
 * `domain` equal to the `From` address's domain. False otherwise — including for
 * an empty verdict list (no `Authentication-Results` header from a trusted
 * `authserv-id`, which is "unknown", not "fine") and for a `From` with no single
 * mailbox to align against.
 *
 * SECURITY — the two halves are each load-bearing.
 *
 * **Alignment.** A bare `pass` proves nothing about `From`. SPF authenticates the
 * envelope `MAIL FROM` domain and DKIM the signing `d=`, both attacker-chosen, so
 * `spf=pass`+`dkim=pass` for `evil.example` is routine on a message whose `From`
 * says `ceo@victim.example`. Only a clause whose own `domain` equals the `From`
 * domain vouches for it. Alignment is STRICT (RFC 7489): there is no
 * public-suffix list here, so `mail.example.com` does not vouch for
 * `example.com`. A pass reporting no domain (`null`) cannot be aligned and is
 * rejected. A DMARC pass already checked alignment at the MX.
 *
 * **Every clause, not the first.** One header legitimately reports a method more
 * than once (an ESP-relayed message is DKIM-signed by both the relay and the
 * author domain), and the aligned clause is not reliably the first, so reading
 * only the first bounced fully authenticated mail. "Any clause passes AND aligns"
 * stays strictly narrower than a bare pass: a clause vouching for some other
 * domain contributes nothing.
 */
const authenticatesFrom = (email: InboundEmail): boolean => {
    const from = fromDomain(email.from);

    if (from === undefined) {
        return false;
    }

    const alignedPass = (results: ReadonlyArray<InboundAuthResult>): boolean => results.some((entry) => entry.result === "pass" && entry.domain === from);

    const { dkim, dmarc, spf } = email.authentication;

    return alignedPass(dmarc) || alignedPass(spf) || alignedPass(dkim);
};

export { authenticatesFrom, parseInboundEmail };
export type { InboundAttachment, InboundAuthentication, InboundAuthResult, InboundEmail, ParseInboundEmailOptions, RawInboundEmail };
