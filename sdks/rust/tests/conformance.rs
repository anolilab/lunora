//! Protocol-conformance tests: drive the Rust SDK against the shared golden
//! fixtures in `protocol/fixtures/`, the same files the TypeScript client and
//! the Python, Go, Ruby and Swift ports are tested against.

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;

use lunora::client::{
    build_connect_frame, build_rpc_body, build_shape_subscribe_frame, build_subscribe_frame, build_unsubscribe_frame, parse_rpc_response, Client, ClientError,
    WatchEvent, CODE_INVALID_FRAME, MAX_PENDING_POKES,
};
use lunora::key::{stable_stringify, stable_wire_key};
use lunora::submit::is_transient;
use lunora::wire::{decode_wire, encode_wire, from_json, from_model_json, WireValue, MAX_BIGINT_DIGITS, MAX_DEPTH, MAX_EXACT_INTEGER, TAG};
use serde_json::{json, Value};

// The optimistic-layer and offline-queue cases live in their own file, dispatched
// from the manifest arm below like every other case. A subdirectory module, not a
// second `tests/*.rs`, because cargo would compile that as its own test binary
// with no `#[test]` in it — the manifest must stay the only entry point.
mod offline_cases;

// The socket session and whisper cases. Same arrangement: plain functions, dispatched
// from the manifest arms below and wrapped in `#[test]`s at the foot of this file.
mod socket_cases;
// The subscription retry hint. Not manifest cases yet, so only the `#[test]` wrappers
// at the foot of this file run them.
mod retry_cases;
// The paced re-subscribe after a reconnect. Same arrangement as the retry hint.
mod resubscribe_cases;
// The frame-replay differential against the reference client. Same arrangement as the socket cases.
mod frame_replay_cases;

use offline_cases::{
    batch_entry_cap_matches_protocol, offline_flush_batch_splits_on_envelopeless_413, offline_flush_batch_splits_on_payload_too_large,
    offline_flush_batches_multiple_writes, offline_flush_classifies_single_and_batch_alike, offline_flush_empty_shard_key_routes_to_default,
    offline_flush_replays_and_confirms_optimistic, offline_flush_undecodable_result_settles_committed, offline_flush_unencodable_write_settles_terminal,
    offline_online_only_leaves_normal_writes_queued, offline_online_only_refused_when_disconnected, offline_online_only_sends_when_connected,
    offline_online_only_transport_failure_refused, offline_queue_drains_only_the_named_shard, offline_queue_fifo_replay_order,
    offline_queue_hydrate_overflow_settles_discarded, offline_queue_hydrate_stale_settles_discarded, offline_queue_hydrates_persisted_writes,
    offline_queue_identity_gate_rejects_replay, offline_queue_overflow_evicts_oldest, offline_queue_precondition_drops_stale_write,
    offline_token_without_identity_is_refused, offline_write_held_for_credential_replays_after_token_refresh, optimistic_cursorless_frame_preserves_cursor,
    optimistic_layer_drops_on_commit_cursor, optimistic_layer_drops_on_settled_frame, optimistic_layer_rebases_onto_server_frame,
    optimistic_layer_rolls_back_on_failure,
};

/// Walks up from the crate directory to the repo's `protocol/fixtures`.
fn fixtures_dir() -> PathBuf {
    let mut directory = PathBuf::from(env!("CARGO_MANIFEST_DIR"));

    for _ in 0..8 {
        let candidate = directory.join("protocol/fixtures");

        if candidate.is_dir() {
            return candidate;
        }

        if !directory.pop() {
            break;
        }
    }

    panic!("could not locate protocol/fixtures");
}

fn fixture(name: &str) -> Value {
    let raw = fs::read_to_string(fixtures_dir().join(name)).expect("fixture readable");

    serde_json::from_str(&raw).expect("fixture parses")
}

/// Re-serialises so two structures compare as text with a canonical key order,
/// independent of the order the fixture file happens to use.
fn canonical(value: &Value) -> String {
    stable_stringify(value)
}

/// Renders a value the way `client.rs` puts it on the socket, with `serde_json`.
/// Separate from `canonical`, which is free to normalise: `stable_stringify`
/// spells every number the ECMAScript way, so `1.0` and `1` compare EQUAL
/// through it — the divergence a round-trip case exists to catch. Dart's dates
/// went out as `1700000000000.0` for exactly that reason, on a green suite.
fn wire_text(value: &Value) -> String {
    serde_json::to_string(value).expect("serialize")
}

/// Fails if this run did not exercise every case in the shared manifest.
///
/// libtest has no after-all hook and no cross-test state a final check could
/// read, so the manifest DRIVES the run rather than auditing it afterwards:
/// every name in `protocol/conformance-cases.json` is dispatched to the function
/// that asserts it, and a name with no arm fails here. The cases below are plain
/// functions rather than `#[test]`s for that reason — this is the only entry
/// point, so a case cannot be silently detached from its manifest name. The cost
/// is that the first failing case ends the run; the panic names the assertion.
#[test]
fn conformance_manifest_is_covered() {
    let manifest: Value = {
        let path = fixtures_dir().parent().expect("protocol dir").join("conformance-cases.json");
        let raw = fs::read_to_string(&path).unwrap_or_else(|error| panic!("{} unreadable: {error}", path.display()));

        serde_json::from_str(&raw).expect("manifest parses")
    };

    let required = manifest["required"].as_array().expect("required");

    assert!(!required.is_empty(), "the manifest must list at least one required case");

    for name in required {
        match name.as_str().expect("case name is a string") {
            "wire_codec_round_trip" => wire_codec_round_trip(),
            "undefined_is_distinct_from_null" => undefined_is_distinct_from_null(),
            "over_long_bigint_rejected" => over_long_bigint_rejected(),
            "malformed_values_rejected" => malformed_values_rejected(),
            "depth_cap_enforced" => depth_cap_enforced(),
            "exact_integer_range_enforced" => exact_integer_range_enforced(),
            "stable_wire_key_fixtures" => stable_wire_key_fixtures(),
            "format_number_matches_ecmascript" => format_number_matches_ecmascript(),
            "key_order_matches_utf16" => key_order_matches_utf16(),
            "string_escaping_matches_json_stringify" => string_escaping_matches_json_stringify(),
            "empty_shard_key_is_omitted" => empty_shard_key_is_omitted(),
            "rpc_request_bodies" => rpc_request_bodies(),
            "rpc_responses" => rpc_responses(),
            "non_2xx_without_error_envelope_fails" => non_2xx_without_error_envelope_fails(),
            "client_frame_builders" => client_frame_builders(),
            "server_frame_consumer" => server_frame_consumer(),
            // The `complete` case lives inside the `serverFrames` loop, which is
            // where every other frame's expectations already are. Two manifest
            // names, one dispatch: the loop asserts both.
            "complete_frame_cancels_without_dropping_the_subscription" => server_frame_consumer(),
            "subscription_stream_yields_frame_values_in_order" => subscription_stream_yields_frame_values_in_order(),
            "shape_subscribe_frame" => shape_subscribe_frame(),
            "shape_subscriptions_resend_after_reconnect" => shape_subscriptions_resend_after_reconnect(),
            "poke_sequence_materialises_rows" => poke_sequence_materialises_rows(),
            "poke_parts_do_not_apply_before_poke_end" => poke_parts_do_not_apply_before_poke_end(),
            "shape_reset_poke_replaces_membership" => reset_poke_replaces_the_view(),
            "pending_poke_buffers_are_bounded" => pending_poke_buffers_are_bounded(),
            "optimistic_layer_rebases_onto_server_frame" => optimistic_layer_rebases_onto_server_frame(),
            "optimistic_layer_drops_on_commit_cursor" => optimistic_layer_drops_on_commit_cursor(),
            "optimistic_layer_drops_on_settled_frame" => optimistic_layer_drops_on_settled_frame(),
            "optimistic_layer_rolls_back_on_failure" => optimistic_layer_rolls_back_on_failure(),
            "offline_queue_fifo_replay_order" => offline_queue_fifo_replay_order(),
            "offline_queue_drains_only_the_named_shard" => offline_queue_drains_only_the_named_shard(),
            "offline_queue_overflow_evicts_oldest" => offline_queue_overflow_evicts_oldest(),
            "offline_queue_precondition_drops_stale_write" => offline_queue_precondition_drops_stale_write(),
            "offline_online_only_refused_when_disconnected" => offline_online_only_refused_when_disconnected(),
            "offline_online_only_sends_when_connected" => offline_online_only_sends_when_connected(),
            "offline_online_only_transport_failure_refused" => offline_online_only_transport_failure_refused(),
            "offline_online_only_leaves_normal_writes_queued" => offline_online_only_leaves_normal_writes_queued(),
            "offline_queue_hydrates_persisted_writes" => offline_queue_hydrates_persisted_writes(),
            "offline_queue_identity_gate_rejects_replay" => offline_queue_identity_gate_rejects_replay(),
            "offline_flush_replays_and_confirms_optimistic" => offline_flush_replays_and_confirms_optimistic(),
            "offline_flush_batches_multiple_writes" => offline_flush_batches_multiple_writes(),
            "offline_flush_unreadable_slot_is_retried" => offline_flush_batches_multiple_writes(),
            "offline_flush_batch_splits_on_payload_too_large" => offline_flush_batch_splits_on_payload_too_large(),
            "optimistic_cursorless_frame_preserves_cursor" => optimistic_cursorless_frame_preserves_cursor(),
            "offline_queue_hydrate_overflow_settles_discarded" => offline_queue_hydrate_overflow_settles_discarded(),
            "offline_queue_hydrate_stale_settles_discarded" => offline_queue_hydrate_stale_settles_discarded(),
            "offline_flush_unencodable_write_settles_terminal" => offline_flush_unencodable_write_settles_terminal(),
            "batch_entry_cap_matches_protocol" => batch_entry_cap_matches_protocol(),
            "offline_flush_empty_shard_key_routes_to_default" => offline_flush_empty_shard_key_routes_to_default(),
            "offline_flush_undecodable_result_settles_committed" => offline_flush_undecodable_result_settles_committed(),
            "offline_flush_classifies_single_and_batch_alike" => offline_flush_classifies_single_and_batch_alike(),
            "offline_flush_batch_splits_on_envelopeless_413" => offline_flush_batch_splits_on_envelopeless_413(),
            "offline_write_held_for_credential_replays_after_token_refresh" => offline_write_held_for_credential_replays_after_token_refresh(),
            "shape_poke_with_undecodable_row_is_refused_whole" => shape_poke_with_undecodable_row_is_refused_whole(),
            "malformed_frames_are_ignored_without_raising" => malformed_frames_are_ignored_without_raising(),
            "rpc_unreadable_success_body_raises_sdk_error" => rpc_unreadable_success_body_raises_sdk_error(),
            "subscription_stream_ends_on_close" => subscription_stream_ends_on_close(),
            "identity_change_evicts_previous_session" => identity_change_evicts_previous_session(),
            "auth_token_redacted_when_printed" => auth_token_redacted_when_printed(),
            "offline_token_without_identity_is_refused" => offline_token_without_identity_is_refused(),
            "subscribe_refused_for_rate_is_retried_at_the_hint" => retry_cases::subscribe_refused_for_rate_is_retried_at_the_hint(),
            "connect_frame_first_and_carries_session_token" => socket_cases::connect_frame_first_and_carries_session_token(),
            "ws_url_carries_only_the_admin_ticket" => socket_cases::ws_url_carries_only_the_admin_ticket(),
            "attach_socket_carries_connection_context" => socket_cases::attach_socket_carries_connection_context(),
            "close_codes_drive_token_expiry" => socket_cases::close_codes_drive_token_expiry(),
            "whisper_frames_join_send_and_deliver" => socket_cases::whisper_frames_join_send_and_deliver(),
            "whisper_topics_rejoin_after_reconnect" => socket_cases::whisper_topics_rejoin_after_reconnect(),
            // Not in the manifest yet, so only the standalone tests run them until it lists them.
            "frame_replay_matches_reference" => frame_replay_cases::frame_replay_matches_reference(),
            "subscription_retry_hint_resubscribes_once" => retry_cases::subscription_retry_hint_resubscribes_once(),
            other => panic!("protocol/conformance-cases.json requires case {other:?}, which this suite does not implement"),
        }
    }
}

fn wire_codec_round_trip() {
    let document = fixture("wire-codec.json");
    let cases = document["cases"].as_array().expect("cases");

    assert!(cases.len() > 10, "fixture should carry the full case set");

    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        let encoded = &case["encoded"];
        let round_tripped = encode_wire(&decode_wire(encoded).expect("decode")).expect("encode");
        // A handful of shapes are legitimately not fixed points — a bare [TAG]
        // array is escaped on the way out, an `undefined` object field is
        // dropped — and carry the expected re-encoding.
        let expected = case.get("reencoded").unwrap_or(encoded);

        assert_eq!(canonical(&round_tripped), canonical(expected), "round-trip mismatch for {name}");

        // And again as the BYTES the transport sends: a round-trip assertion
        // measured on a string the transport never sends cannot see the
        // divergence it exists to catch.
        assert_eq!(wire_text(&round_tripped), wire_text(expected), "wire-text mismatch for {name}");
    }
}

fn undefined_is_distinct_from_null() {
    let encoded = encode_wire(&WireValue::Object(vec![
        ("dropped".into(), WireValue::Undefined),
        ("kept".into(), WireValue::Null),
    ]))
    .expect("encode");

    assert!(
        encoded.get("dropped").is_none(),
        "an undefined object field must be dropped, matching JSON.stringify"
    );
    assert_eq!(encoded.get("kept"), Some(&Value::Null), "a null object field must be kept");

    // In an array position the slot must survive, or every later element shifts.
    let in_array = encode_wire(&WireValue::Array(vec![WireValue::Undefined, WireValue::Number(1.0)])).expect("encode");

    assert_eq!(in_array[0], json!([TAG, "undefined"]));
}

fn over_long_bigint_rejected() {
    let over_long = "9".repeat(MAX_BIGINT_DIGITS + 1);

    assert!(decode_wire(&json!([TAG, "bigint", over_long])).is_err());
    assert!(decode_wire(&json!([TAG, "bigint", "12x4"])).is_err());
    assert_eq!(decode_wire(&json!([TAG, "bigint", "-42"])).expect("decode"), WireValue::BigInt("-42".into()));
}

/// Walks the shared rejection list.
///
/// The list is data (`protocol/fixtures/wire-codec.json`), not a per-suite
/// invention: a rejection each port hard-codes for itself is a rejection only
/// some ports have, which is exactly how THIS port's hand-rolled base64 decoder
/// went on accepting `"AQIDA"` and `"AQ=ID"` — handing short, valid-looking
/// bytes to application code — while seven ports rejected both.
fn malformed_values_rejected() {
    let document = fixture("wire-codec.json");
    let rejected = document["rejected"].as_array().expect("rejected");

    assert!(!rejected.is_empty(), "the fixture must carry a rejection list");

    for case in rejected {
        let name = case["name"].as_str().unwrap_or("?");

        assert!(decode_wire(&case["encoded"]).is_err(), "{name} must be rejected");
    }

    assert_eq!(decode_wire(&json!([TAG, "bytes", "AQID"])).expect("decode"), WireValue::Bytes(vec![1, 2, 3]));

    // A bare [TAG] is NOT malformed: it is the forward-compat shape, and the
    // reference hands it back as an ordinary array.
    assert_eq!(
        decode_wire(&json!([TAG])).expect("decode"),
        WireValue::Array(vec![WireValue::String(TAG.into())])
    );
}

/// An integer a float64 cannot hold exactly must not silently become a
/// different integer on the wire.
///
/// `WireValue::Number` IS an `f64`, so this port cannot carry such an integer
/// through the codec at all — the exposure is `from_json`, where a generated
/// model's `i64` field arrives as a `serde_json` integer with every digit still
/// intact. Narrowing it there rounded it silently; it now keeps its digits as a
/// bigint, which a `v.number()` field rejects loudly at the server instead.
fn exact_integer_range_enforced() {
    // An integral number is written as a JSON integer, not `1.0` — that is what
    // `JSON.stringify` writes, and the conformance comparison normalises both
    // sides through `stable_stringify`, so it could not see the difference.
    assert_eq!(encode_wire(&WireValue::Number(1.0)).expect("encode"), json!(1));
    assert_eq!(
        encode_wire(&WireValue::Number(MAX_EXACT_INTEGER)).expect("encode"),
        json!(9_007_199_254_740_991_i64)
    );
    assert_eq!(encode_wire(&WireValue::Number(3.5)).expect("encode"), json!(3.5));

    assert_eq!(from_json(&json!(9_007_199_254_740_993_u64)), WireValue::BigInt("9007199254740993".into()));
    assert_eq!(from_json(&json!(-9_007_199_254_740_993_i64)), WireValue::BigInt("-9007199254740993".into()));

    // In range, and a float of any magnitude, stay plain numbers.
    assert_eq!(from_json(&json!(9_007_199_254_740_991_i64)), WireValue::Number(MAX_EXACT_INTEGER));
    assert_eq!(from_json(&json!(1e300)), WireValue::Number(1e300));
}

fn depth_cap_enforced() {
    let mut nested = json!("leaf");

    for _ in 0..(MAX_DEPTH + 2) {
        nested = json!([nested]);
    }

    assert!(decode_wire(&nested).is_err());

    // The ENCODE side too, as the Swift and JVM ports assert: a cap that only
    // guards the inbound direction lets this process build the payload that
    // crashes the peer.
    let mut deep = WireValue::String("leaf".to_string());

    for _ in 0..(MAX_DEPTH + 2) {
        deep = WireValue::Array(vec![deep]);
    }

    assert!(encode_wire(&deep).is_err());

    // And the boundary, or a cap that regressed to ANY smaller value still
    // passed the two assertions above: exactly MAX_DEPTH deep must round-trip.
    let mut deepest = json!("leaf");

    for _ in 0..MAX_DEPTH {
        deepest = json!([deepest]);
    }

    let decoded = decode_wire(&deepest).expect("a value nested exactly MAX_DEPTH deep must decode");

    assert_eq!(encode_wire(&decoded).expect("re-encode"), deepest);
}

fn stable_wire_key_fixtures() {
    let document = fixture("stable-wire-key.json");

    for case in document["cases"].as_array().expect("cases") {
        let name = case["name"].as_str().unwrap_or("?");
        let decoded = decode_wire(&case["args"]).expect("decode");

        assert_eq!(stable_wire_key(&decoded).expect("key"), case["key"].as_str().unwrap(), "{name}");
    }

    for case in document["typed"].as_array().expect("typed") {
        let name = case["name"].as_str().unwrap_or("?");
        let decoded = decode_wire(&case["wireArgs"]).expect("decode");

        assert_eq!(stable_wire_key(&decoded).expect("key"), case["key"].as_str().unwrap(), "{name}");
    }
}

/// Expected spellings captured from a real JS engine, not derived from the spec
/// — the two disagreed for the Go and Ruby ports before this test existed.
fn format_number_matches_ecmascript() {
    for (value, want) in [
        (0.0, "0"),
        (3.0, "3"),
        (1.5, "1.5"),
        (-2.5, "-2.5"),
        (1e-5, "0.00001"),
        (1e-6, "0.000001"),
        (1e-7, "1e-7"),
        (1.5e-7, "1.5e-7"),
        (1e-21, "1e-21"),
        (1e20, "100000000000000000000"),
        (1e21, "1e+21"),
        // An integral double past 2^53: ECMAScript prints the SHORTEST digits
        // that read back as the same double and zero-pads, so this is not the
        // exact expansion 1152921504606846976 that `{:.0}` writes.
        (1.152_921_504_606_847e18, "1152921504606847000"),
        // Negative zero keeps its sign in a key.
        (-0.0, "-0"),
        // Exactly halfway between two shortest candidates (…719.25, …467.625):
        // ECMAScript takes the EVEN digit, where Rust's shortest formatter
        // rounds the tie up and spelled these …719.3 and …467.63.
        (-1_447_690_133_445_719.2, "-1447690133445719.2"),
        (180_078_061_673_467.62, "180078061673467.62"),
        (-132_405_809_496.453_12, "-132405809496.45312"),
    ] {
        assert_eq!(stable_stringify(&json!(value)), want, "formatting {value}");
    }
}

/// JavaScript sorts by UTF-16 code unit, so an astral character is its high
/// surrogate (0xD83D) and sorts after U+2028 but before U+FFFD. Rust's UTF-8
/// byte-wise `Ord` puts it last — a different dedup key for identical args.
fn key_order_matches_utf16() {
    let rendered = stable_stringify(&json!({ "A": 1, "\u{2028}": 2, "\u{1F600}": 3, "\u{FFFD}": 4 }));

    assert_eq!(rendered, "{\"A\":1,\"\u{2028}\":2,\"\u{1F600}\":3,\"\u{FFFD}\":4}");
}

fn string_escaping_matches_json_stringify() {
    // JSON.stringify leaves <, > and & raw and does not escape U+2028/U+2029.
    assert_eq!(stable_stringify(&json!("a<b>&c")), "\"a<b>&c\"");
    assert_eq!(stable_stringify(&json!("\u{2028}\u{2029}")), "\"\u{2028}\u{2029}\"");
    assert_eq!(stable_stringify(&json!("tab\there")), "\"tab\\there\"");
}

fn rpc_request_bodies() {
    let document = fixture("rpc.json");

    for case in document["request"]["cases"].as_array().expect("cases") {
        let name = case["name"].as_str().unwrap_or("?");
        let args = if case.get("args").is_some() {
            decode_wire(&case["args"]).expect("decode")
        } else {
            decode_wire(&case["argsWire"]).expect("decode")
        };

        let body = build_rpc_body(
            case["functionPath"].as_str().expect("functionPath"),
            &args,
            case.get("shardKey").and_then(Value::as_str),
        )
        .expect("build");

        assert_eq!(canonical(&body), canonical(&case["body"]), "{name}");
    }
}

/// An EMPTY shard key is absent, not the shard named `""`.
///
/// A manifest case now, so every port is held to it — it used to be this suite's
/// own test on the grounds that only some ports ever sent it, which is precisely
/// the reason to make it required rather than local. It is the one place
/// where getting it wrong is worse than the bug it replaced: this client treats
/// `""` and `None` as one shard wherever it matches a subscription or drains the
/// queue, so a `""` that reached the wire would route the write to a DIFFERENT
/// Durable Object than the subscription it updated. Both builders that carry a
/// shard key are asserted, because normalising one and not the other is the same
/// split.
fn empty_shard_key_is_omitted() {
    let body = build_rpc_body("messages:send", &WireValue::Object(Vec::new()), Some("")).expect("build");

    assert!(body.get("shardKey").is_none(), "an empty shard key is omitted from the body");
    assert_eq!(
        canonical(&body),
        canonical(&build_rpc_body("messages:send", &WireValue::Object(Vec::new()), None).expect("build")),
        "and is byte-identical to sending none"
    );

    let client = Client::new("https://app.example", None);

    assert!(!client.ws_url(Some(""), None).contains("shard="), "nor does it name a shard on the socket");
    assert_eq!(client.ws_url(Some(""), None), client.ws_url(None, None));
    // A real key still rides both, or the normalisation would have eaten sharding.
    assert!(client.ws_url(Some("room-1"), None).contains("shard=room%2D1"));
    assert_eq!(
        build_rpc_body("messages:send", &WireValue::Object(Vec::new()), Some("room-1")).expect("build")["shardKey"],
        json!("room-1")
    );
}

fn rpc_responses() {
    let document = fixture("rpc.json");

    for case in document["responseOk"].as_array().expect("responseOk") {
        let name = case["name"].as_str().unwrap_or("?");
        let value = parse_rpc_response(&case["response"], 200).expect("parse");

        assert_eq!(
            canonical(&encode_wire(&value).expect("encode")),
            canonical(&case["response"]["result"]),
            "{name}"
        );
    }

    for case in document["responseError"].as_array().expect("responseError") {
        let name = case["name"].as_str().unwrap_or("?");

        match parse_rpc_response(&case["response"], 400) {
            Err(ClientError::Api(error)) => {
                assert_eq!(error.code, case["code"].as_str().unwrap(), "{name}");
                assert_eq!(error.message, case["message"].as_str().unwrap(), "{name}");

                if case["dataDropped"] == json!(true) {
                    assert_eq!(error.data, None, "{name}: undecodable data is dropped");
                }

                assert_error_detail(name, case, error.data.as_ref(), (&error.hint, &error.why, &error.docs_url));
            }
            other => panic!("expected an ApiError for {name}, got {other:?}"),
        }
    }
}

/// The advice an error carries beside its code: each given field equals, and
/// `noDetail` asserts data, hint, why and docsUrl all absent.
fn assert_error_detail(name: &str, expect: &Value, data: Option<&WireValue>, (hint, why, docs_url): (&Option<String>, &Option<String>, &Option<String>)) {
    if expect["noDetail"] == json!(true) {
        assert_eq!((data, hint, why, docs_url), (None, &None, &None, &None), "{name}: malformed detail is absent");
    }

    for (key, got) in [("hint", hint), ("why", why), ("docsUrl", docs_url)] {
        if let Some(want) = expect[key].as_str() {
            assert_eq!(got.as_deref(), Some(want), "{name}: {key}");
        }
    }

    if let Some(wire) = expect.get("dataWire") {
        assert_eq!(canonical(&encode_wire(data.expect("data")).expect("encode")), canonical(wire), "{name}: data");
    }
}

fn non_2xx_without_error_envelope_fails() {
    // protocol/README.md §4.2. Without the status check this returned a null
    // result and no error — the caller believes its mutation committed. The
    // fixture's non-object `error` slots are the other half: a slot holding a
    // string, a null or an array is not an envelope either, and a port reading
    // one without a type check raises its LANGUAGE's error rather than the
    // SDK's, escaping every handler the caller wrote.
    let document = fixture("rpc.json");

    for case in document["responseTransportError"].as_array().expect("responseTransportError") {
        let name = case["name"].as_str().unwrap_or("?");
        let status = case["status"].as_u64().expect("status") as u16;

        let Err(ClientError::Api(error)) = parse_rpc_response(&case["response"], status) else {
            panic!("{name}: a non-2xx with no error envelope must fail");
        };

        // The CODE is unchanged, per §4.2. What is new is the flag beside it: this
        // body never came from a Lunora function, so nothing reached the shard and a
        // lone queued write must not be dropped for being alone.
        assert_eq!(error.code, case["code"].as_str().unwrap(), "{name}");
        assert!(error.transient, "{name}: an envelope-less non-2xx reached no verdict");
        assert!(is_transient(&ClientError::Api(error)));
    }

    // A CODED envelope is a verdict whatever its status: the code alone decides
    // a replay, so a coded 5xx is exactly as terminal as a coded 4xx
    // (`offline_flush_classifies_single_and_batch_alike`).
    let coded = |status| match parse_rpc_response(&json!({ "error": { "code": "BAD_REQUEST", "message": "no" } }), status) {
        Err(ClientError::Api(error)) => is_transient(&ClientError::Api(error)),
        other => panic!("expected an ApiError, got {other:?}"),
    };

    assert!(!coded(503));
    assert!(!coded(400));
}

/// A connect golden with the `pageDelta` capability laid over it.
pub(crate) fn with_page_delta(golden: &Value) -> Value {
    let mut frame = golden.clone();

    frame["caps"] = json!(["pageDelta"]);

    frame
}

fn client_frame_builders() {
    let document = fixture("ws-frames.json");
    let frames = &document["clientFrames"];
    let args = WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]);

    // Every connect announces `pageDelta` (and not `refreshBatch`, which this port
    // does not handle), so the expected plain connect is the capability golden.
    assert_eq!(
        canonical(&build_connect_frame(Some("client-test"), None, None)),
        canonical(&frames["connect-with-page-delta-caps"])
    );
    assert_eq!(
        canonical(&build_connect_frame(Some("client-test"), Some(&json!({ "roomId": "general" })), None)),
        canonical(&with_page_delta(&frames["connect-with-context"]))
    );
    assert_eq!(
        canonical(&build_subscribe_frame("sub_1", "messages:list", &args, None, None, None).expect("build")),
        canonical(&frames["subscribe-cold"])
    );
    assert_eq!(
        canonical(&build_subscribe_frame("sub_1", "messages:list", &args, None, Some(&json!(12)), Some(&json!("e1"))).expect("build")),
        canonical(&frames["subscribe-resume"])
    );
    assert_eq!(canonical(&build_unsubscribe_frame("sub_1")), canonical(&frames["unsubscribe"]));
}

fn server_frame_consumer() {
    let document = fixture("ws-frames.json");
    let mut cancellations = 0;

    for case in document["serverFrames"].as_array().expect("serverFrames") {
        let name = case["name"].as_str().unwrap_or("?");
        let mut client = Client::new("https://app.example", None);
        let sent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let outbound = Arc::clone(&sent);

        client.attach_socket(
            Box::new(move |frame| {
                outbound.lock().expect("sent").push(frame.clone());
            }),
            None,
        );

        // `Arc<Mutex<_>>` rather than `Rc<RefCell<_>>`: the handler aliases are
        // `Send`, which is what makes `Client` itself `Send` and shareable — see
        // `concurrent_subscribe_and_handle_frame`.
        let seen: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
        let errors = Arc::new(Mutex::new(Vec::new()));
        let seen_handle = Arc::clone(&seen);
        let errors_handle = Arc::clone(&errors);

        client.subscribe(
            "messages:list",
            WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]),
            Some(Box::new(move |value| seen_handle.lock().expect("seen").push(value.clone()))),
            Some(Box::new(move |error| errors_handle.lock().expect("errors").push(error.clone()))),
        );

        sent.lock().expect("sent").clear();

        let kind = client.handle_frame(&case["frame"].to_string()).expect("handle");
        let expect = &case["expect"];

        assert_eq!(kind.as_deref(), expect["kind"].as_str(), "{name}");

        if let Some(value_wire) = expect.get("valueWire") {
            let seen = seen.lock().expect("seen");

            assert_eq!(seen.len(), 1, "onData should fire once for {name}");
            assert_eq!(canonical(&encode_wire(&seen[0]).expect("encode")), canonical(value_wire), "{name}");
        }

        if expect["kind"] == json!("error") {
            let errors = errors.lock().expect("errors");

            assert_eq!(errors.len(), 1, "{name}");
            assert_eq!(errors[0].code.as_deref(), expect["code"].as_str(), "{name}");
            assert_error_detail(name, expect, errors[0].data.as_ref(), (&errors[0].hint, &errors[0].why, &errors[0].docs_url));
        }

        // Cancelled AND kept. Removing the entry takes it out of the map
        // `resend_subscriptions` walks, which froze the query across every
        // future reconnect — and dropped the stream's `Sender` with it, so the
        // consumer saw a bare `RecvError` instead of a coded cancellation.
        if expect["resendsAfterReconnect"] == json!(true) {
            cancellations += 1;

            {
                let errors = errors.lock().expect("errors");

                assert_eq!(errors.len(), 1, "{name}");
                assert_eq!(errors[0].code.as_deref(), expect["code"].as_str(), "{name}");
                assert_eq!(errors[0].message.as_str(), expect["message"].as_str().expect("message"), "{name}");
            }

            client.resend_subscriptions().expect("resend");

            let outbound = sent.lock().expect("sent");
            let resubscribed: Vec<&str> = outbound
                .iter()
                .filter(|frame| frame["type"] == json!("subscribe"))
                .map(|frame| frame["id"].as_str().unwrap_or("?"))
                .collect();

            assert_eq!(resubscribed, vec![expect["id"].as_str().expect("id")], "{name}");
        }
    }

    // A conditional assertion that never runs is worse than none: without this,
    // renaming the fixture key would leave every suite green.
    assert_eq!(cancellations, 1, "serverFrames must carry one cancelling case");

    a_refused_payload_stays_on_its_own_subscription();
    page_delta_frames_merge_into_the_cached_result();
}

/// Each `pageDeltaFrames` case seeds the subscription with `baseWire`, applies the
/// row-change frame, and expects the merged value.
fn page_delta_frames_merge_into_the_cached_result() {
    let document = fixture("ws-frames.json");
    let cases = document["pageDeltaFrames"].as_array().expect("pageDeltaFrames");

    assert_eq!(cases.len(), 9, "pageDeltaFrames must carry the nine merge cases");

    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        let id = case["frame"]["id"].as_str().expect("frame id");
        let mut client = Client::new("https://app.example", None);
        let seen: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
        let seen_handle = Arc::clone(&seen);
        let subscribed = client.subscribe(
            "messages:list",
            WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]),
            Some(Box::new(move |value| seen_handle.lock().expect("seen").push(value.clone()))),
            None,
        );

        assert_eq!(subscribed, id, "{name}: the fixture frame targets the first subscription");

        let seed = json!({ "id": id, "type": "data", "data": case["baseWire"] });

        client.handle_frame(&seed.to_string()).expect("seed");
        seen.lock().expect("seen").clear();

        let kind = client.handle_frame(&case["frame"].to_string()).expect("handle");

        assert_eq!(kind.as_deref(), case["expect"]["kind"].as_str(), "{name}");

        let seen = seen.lock().expect("seen");

        assert_eq!(seen.len(), 1, "onData should fire once for {name}");
        assert_eq!(
            canonical(&encode_wire(&seen[0]).expect("encode")),
            canonical(&case["expect"]["valueWire"]),
            "{name}"
        );
    }
}

#[test]
fn page_delta_frames_merge() {
    page_delta_frames_merge_into_the_cached_result();
}

/// A subscription on `messages:list` with every observable recorded: the frames
/// it sends, the values it publishes and the error codes it raises.
struct DeltaHarness {
    client: Client,
    sent: Arc<Mutex<Vec<Value>>>,
    seen: Arc<Mutex<Vec<WireValue>>>,
    errors: Arc<Mutex<Vec<String>>>,
}

fn delta_harness(identity: Option<String>) -> DeltaHarness {
    let mut client = Client::new("https://app.example", None);
    let sent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let outbound = Arc::clone(&sent);

    client.attach_socket(Box::new(move |frame| outbound.lock().expect("sent").push(frame.clone())), None);
    client.set_identity(identity).expect("set");

    let seen: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
    let seen_handle = Arc::clone(&seen);
    let errors: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let errors_handle = Arc::clone(&errors);

    client.subscribe(
        "messages:list",
        WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]),
        Some(Box::new(move |value| seen_handle.lock().expect("seen").push(value.clone()))),
        Some(Box::new(move |error| {
            errors_handle.lock().expect("errors").push(error.code.clone().unwrap_or_default());
        })),
    );

    DeltaHarness { client, sent, seen, errors }
}

impl DeltaHarness {
    /// Feeds one frame and returns the error codes it raised.
    fn feed(&mut self, frame: &Value) -> Vec<String> {
        self.errors.lock().expect("errors").clear();
        self.client.handle_frame(&frame.to_string()).expect("handle");

        self.errors.lock().expect("errors").clone()
    }

    /// Runs fixture steps: a frame with its publish count (and optionally the
    /// published value and the error codes it raised), or a resend checked against
    /// the resume position it names.
    fn run_steps(&mut self, name: &str, steps: &Value) {
        for (index, step) in steps.as_array().expect("steps").iter().enumerate() {
            if let Some(resume) = step.get("resume") {
                self.sent.lock().expect("sent").clear();
                self.client.resend_subscriptions().expect("resend");

                let frames = self.sent.lock().expect("sent");
                let subscribe = frames.iter().find(|frame| frame["type"] == json!("subscribe")).expect("a resent subscribe");

                assert_eq!(subscribe["query"]["sinceSeq"], resume["sinceSeq"], "{name} step {index}");
                assert_eq!(subscribe["query"]["sinceEpoch"], resume["sinceEpoch"], "{name} step {index}");

                continue;
            }

            self.seen.lock().expect("seen").clear();

            let raised = self.feed(&step["frame"]);

            if let Some(expected) = step.get("errors") {
                assert_eq!(json!(raised), *expected, "{name} step {index}: error codes");
            }

            let seen = self.seen.lock().expect("seen");

            assert_eq!(seen.len() as u64, step["publishes"].as_u64().expect("publishes"), "{name} step {index}");

            if let Some(value_wire) = step.get("valueWire") {
                assert_eq!(canonical(&encode_wire(&seen[0]).expect("encode")), canonical(value_wire), "{name} step {index}");
            }
        }
    }
}

/// Runs every case under `key`: seed the subscription, then replay the steps.
fn run_page_delta_cases(key: &str, expected: usize) {
    let document = fixture("ws-frames.json");
    let cases = document[key].as_array().unwrap_or_else(|| panic!("{key}"));

    assert_eq!(cases.len(), expected, "{key} must carry its {expected} cases");

    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        let mut harness = delta_harness(None);

        harness.feed(&case["seedFrame"]);
        harness.run_steps(name, &case["steps"]);
    }
}

/// An unmergeable row change poisons the subscription: later delta frames neither
/// publish nor move the resume cursor. A resubscribe or a `data` frame clears it.
#[test]
fn an_unmergeable_run_freezes_the_cursor() {
    run_page_delta_cases("pageDeltaPoisonCases", 3);
}

/// A run of delta frames marked `more` is held and commits once, on its last frame.
#[test]
fn a_delta_run_commits_once_on_its_last_frame() {
    run_page_delta_cases("pageDeltaRunCases", 5);
}

/// A delta frame the decoder refuses reports once, discards the run and freezes the
/// subscription like an unmergeable row change.
#[test]
fn an_undecodable_run_frame_freezes_the_subscription() {
    run_page_delta_cases("undecodableDeltaRunCases", 2);
}

/// Attaching a socket, over a live one or after a failed open, discards every held run: it
/// is one socket's stream, so the next frame merges onto the committed base.
#[test]
fn attaching_a_socket_discards_every_held_run() {
    let document = fixture("ws-frames.json");
    let case = &document["pageDeltaRunCases"][0];
    let mut harness = delta_harness(None);

    harness.feed(&case["seedFrame"]);
    harness.feed(&json!({
        "id": "sub_1", "type": "delta", "more": true,
        "delta": {"key": "m1", "op": "update", "table": "messages",
                  "row": {"_creationTime": 1001, "_id": "m1", "text": "ONE"}},
    }));

    harness.client.attach_socket(Box::new(|_| {}), None);
    harness.seen.lock().expect("seen").clear();
    harness.feed(&json!({
        "id": "sub_1", "type": "delta",
        "delta": {"key": "m2", "op": "update", "table": "messages",
                  "row": {"_creationTime": 1002, "_id": "m2", "text": "TWO"}},
    }));

    let seen = harness.seen.lock().expect("seen");

    assert_eq!(seen.len(), 1, "the final frame publishes once");
    assert!(
        !canonical(&encode_wire(&seen[0]).expect("encode")).contains("ONE"),
        "a run held before the attach must not commit"
    );
}

/// A change of identity drops the cached base and the freeze with it: both belong
/// to the session that was shown them.
#[test]
fn an_identity_change_evicts_the_cached_base_and_the_poison() {
    let document = fixture("ws-frames.json");
    let cases = document["identityChangeEvictionCases"].as_array().expect("identityChangeEvictionCases");
    let identity = |value: &Value| value.as_str().map(str::to_string);

    assert_eq!(cases.len(), 2, "identityChangeEvictionCases must carry its two cases");

    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        let change = &case["identityChange"];
        let mut harness = delta_harness(identity(&change["from"]));

        harness.feed(&case["seedFrame"]);

        if let Some(freeze) = case.get("freezeFrame") {
            let raised = harness.feed(freeze);

            assert_eq!(json!(raised), case["freezeErrors"], "{name}: the freeze is reported once");
        }

        harness.client.set_identity(identity(&change["to"])).expect("set");
        harness.run_steps(name, &case["steps"]);
    }
}

/// A `data` payload the codec refuses reaches THAT subscription's error callback
/// and nothing else.
///
/// Returning it out of `handle_frame` ended the caller's socket read loop — and
/// with it every OTHER subscription on the client — over one bad frame.
fn a_refused_payload_stays_on_its_own_subscription() {
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let errors: Arc<Mutex<Vec<Option<String>>>> = Arc::new(Mutex::new(Vec::new()));
    let recorder = Arc::clone(&errors);
    let seen: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
    let observer = Arc::clone(&seen);

    let first = client.subscribe(
        "messages:list",
        WireValue::Object(Vec::new()),
        None,
        Some(Box::new(move |error| recorder.lock().expect("errors").push(error.code.clone()))),
    );
    let second = client.subscribe(
        "messages:count",
        WireValue::Object(Vec::new()),
        Some(Box::new(move |value| observer.lock().expect("seen").push(value.clone()))),
        None,
    );

    // A bigint tag whose payload is not a number: inside the codec's vocabulary,
    // outside its grammar.
    let refused = format!(r#"{{"cursor":1,"data":["{TAG}","bigint","not-a-number"],"id":"{first}","type":"data"}}"#);
    let kind = client.handle_frame(&refused).expect("a refused payload must not fail handle_frame");

    assert_eq!(kind.as_deref(), Some("error"), "it is reported as an error frame");
    assert_eq!(
        *errors.lock().expect("errors"),
        vec![Some(CODE_INVALID_FRAME.to_string())],
        "on the addressed subscription's own error callback"
    );

    // The read loop survived, so every other subscription still delivers.
    client
        .handle_frame(&format!(r#"{{"cursor":2,"data":7,"id":"{second}","type":"data"}}"#))
        .expect("the next good frame still lands");

    assert_eq!(*seen.lock().expect("seen"), vec![WireValue::Number(7.0)]);
}

/// The channel form of a live query: same subscription, same decode, same order
/// as the callback form.
fn subscription_stream_yields_frame_values_in_order() {
    let document = fixture("ws-frames.json");
    let case = &document["watch"];
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let (events, id) = client.watch(
        "messages:list",
        WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]),
        None,
    );
    let mut seen = Vec::new();

    for frame in case["frames"].as_array().expect("frames") {
        client.handle_frame(&frame.to_string()).expect("handle");

        match events.recv().expect("a streamed event") {
            WatchEvent::Value(value) => seen.push(encode_wire(&value).expect("encode")),
            WatchEvent::Error(error) => panic!("stream error: {}", error.message),
        }
    }

    // Unsubscribing drops the sender, which is what ends the iteration — a
    // consumer that only drops its receiver leaves the subscription open.
    client.unsubscribe(&id);

    assert_eq!(canonical(&json!(seen)), canonical(&case["yielded"]));
    assert!(events.recv().is_err(), "the stream ends once the subscription is dropped");
}

fn shape_subscribe_frame() {
    let document = fixture("ws-frames.json");
    let args = WireValue::Object(vec![("room".into(), WireValue::String("general".into()))]);
    let frame = build_shape_subscribe_frame("shape_1", "roomMessages", Some(&args), None, None, None).expect("build");

    assert_eq!(canonical(&frame), canonical(&document["shape"]["shape-subscribe-cold"]));
}

/// A reconnect re-subscribes BOTH registries.
///
/// A resend that walked only the queries left every `subscribe_shape` view
/// subscribed to a socket that no longer exists — silently, and for the rest of
/// the process's life.
fn shape_subscriptions_resend_after_reconnect() {
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);
    client.subscribe(
        "messages:list",
        WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]),
        None,
        None,
    );
    client.subscribe_shape(
        "roomMessages",
        Some(WireValue::Object(vec![("room".into(), WireValue::String("general".into()))])),
        None,
        None,
    );

    // The cursors a resume carries are written by the frame handler, so they have
    // to exist before the resend is built.
    client
        .handle_frame(r#"{"cursor":9,"data":[],"epoch":"e1","id":"sub_1","type":"data"}"#)
        .expect("data frame");
    client
        .handle_frame(r#"{"epoch":"e1","pokeId":"poke-1","type":"pokeStart"}"#)
        .expect("poke start");
    client
        .handle_frame(r#"{"pokeId":"poke-1","reset":true,"rowsPatch":[],"shapeId":"shape_1","type":"pokePart"}"#)
        .expect("poke part");
    client
        .handle_frame(r#"{"checkpoint":5,"epoch":"e1","pokeId":"poke-1","type":"pokeEnd"}"#)
        .expect("poke end");

    let resent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let recorder = Arc::clone(&resent);

    client.attach_socket(Box::new(move |frame| recorder.lock().expect("resent").push(frame.clone())), None);

    // The attach wrote `connect`; this case is about what the resend adds after it.
    resent.lock().expect("resent").clear();
    client.resend_subscriptions().expect("resend");

    let frames = resent.lock().expect("resent");
    let kinds: Vec<&str> = frames.iter().map(|frame| frame["type"].as_str().unwrap_or_default()).collect();

    assert_eq!(kinds, vec!["subscribe", "shape_subscribe"], "both registries, queries first");
    assert_eq!(frames[0]["query"]["sinceSeq"], json!(9), "the query resumes from its tracked cursor");
    assert_eq!(frames[1]["id"], json!("shape_1"));
    assert_eq!(frames[1]["shape"]["name"], json!("roomMessages"));
    assert_eq!(frames[1]["shape"]["args"], json!({ "room": "general" }));
    assert_eq!(frames[1]["sinceCheckpoint"], json!(5), "and the shape from its tracked checkpoint");
    assert_eq!(frames[1]["sinceEpoch"], json!("e1"));
}

fn poke_sequence_materialises_rows() {
    let document = fixture("ws-frames.json");
    let sequence = document["shape"]["pokeSequence"].as_array().expect("pokeSequence");

    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let delivered: Arc<Mutex<Vec<Vec<WireValue>>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&delivered);

    client.subscribe_shape(
        "roomMessages",
        Some(WireValue::Object(vec![("room".into(), WireValue::String("general".into()))])),
        Some(Box::new(move |rows| {
            handle.lock().expect("delivered").push(rows.iter().copied().cloned().collect())
        })),
        None,
    );

    for frame in sequence {
        client.handle_frame(&frame.to_string()).expect("handle");
    }

    let delivered = delivered.lock().expect("delivered");

    assert_eq!(delivered.len(), 1, "a poke applies atomically at pokeEnd");

    let rows = WireValue::Array(delivered[0].clone());

    assert_eq!(canonical(&encode_wire(&rows).expect("encode")), canonical(&document["shape"]["expectedRows"]));
}

fn poke_parts_do_not_apply_before_poke_end() {
    let document = fixture("ws-frames.json");
    let sequence = document["shape"]["pokeSequence"].as_array().expect("pokeSequence");

    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let fired = Arc::new(Mutex::new(0));
    let handle = Arc::clone(&fired);

    client.subscribe_shape("roomMessages", None, Some(Box::new(move |_rows| *handle.lock().expect("fired") += 1)), None);

    for frame in &sequence[..sequence.len() - 1] {
        client.handle_frame(&frame.to_string()).expect("handle");
    }

    assert_eq!(*fired.lock().expect("fired"), 0, "the view would be torn if parts applied before pokeEnd");
}

/// Drives `shape.resetPokeSequence` on top of the cold-subscribe view: a part
/// flagged `reset: true` carries the shape's whole membership, so `m1` — present
/// in `expectedRows`, absent from the re-seed, and never deleted by an op — must
/// be gone. Merging the seed instead keeps it forever, which is what every
/// disconnect of a `.global()` shape (they full-reseed on every reconnect) used
/// to leave behind.
///
/// Dispatched from the shared manifest now that all eight ports assert it, so
/// a future port cannot go green without it.
fn reset_poke_replaces_the_view() {
    let document = fixture("ws-frames.json");
    let sequence = document["shape"]["pokeSequence"].as_array().expect("pokeSequence");
    let reset_sequence = document["shape"]["resetPokeSequence"].as_array().expect("resetPokeSequence");

    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let delivered: Arc<Mutex<Vec<Vec<WireValue>>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&delivered);

    client.subscribe_shape(
        "roomMessages",
        Some(WireValue::Object(vec![("room".into(), WireValue::String("general".into()))])),
        Some(Box::new(move |rows| {
            handle.lock().expect("delivered").push(rows.iter().copied().cloned().collect())
        })),
        None,
    );

    for frame in sequence.iter().chain(reset_sequence) {
        client.handle_frame(&frame.to_string()).expect("handle");
    }

    let delivered = delivered.lock().expect("delivered");

    assert_eq!(delivered.len(), 2, "one delivery per poke");

    // The re-seed applies to the view the first poke left behind, so this only
    // passes if it CLEARED that view rather than merging onto it.
    let seeded = WireValue::Array(delivered[0].clone());
    let after_reset = WireValue::Array(delivered[1].clone());

    assert_eq!(canonical(&encode_wire(&seeded).expect("encode")), canonical(&document["shape"]["expectedRows"]));
    assert_eq!(
        canonical(&encode_wire(&after_reset).expect("encode")),
        canonical(&document["shape"]["resetExpectedRows"])
    );
}

/// A buffer is only released at its `pokeEnd`. A socket that drops mid-poke never
/// sends one, so its buffer would be retained for the life of the client — one
/// leak per reconnect, and unbounded against a peer that opens pokes it never
/// closes. Asserted black-box: an evicted poke behaves exactly like one that was
/// never opened, which is the only form of this the eight ports can share.
fn pending_poke_buffers_are_bounded() {
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let delivered: Arc<Mutex<Vec<Vec<WireValue>>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&delivered);

    client.subscribe_shape(
        "roomMessages",
        Some(WireValue::Object(vec![("room".into(), WireValue::String("general".into()))])),
        Some(Box::new(move |rows| {
            handle.lock().expect("delivered").push(rows.iter().copied().cloned().collect())
        })),
        None,
    );

    // A poke opened, part-filled, then abandoned when the socket dropped.
    client
        .handle_frame(&json!({ "type": "pokeStart", "pokeId": "stale" }).to_string())
        .expect("pokeStart");
    client
        .handle_frame(
            &json!({
                "type": "pokePart",
                "pokeId": "stale",
                "shapeId": "shape_1",
                "rowsPatch": [{ "op": "insert", "key": "ghost", "value": "ghost-row" }],
            })
            .to_string(),
        )
        .expect("pokePart");

    for index in 0..MAX_PENDING_POKES {
        client
            .handle_frame(&json!({ "type": "pokeStart", "pokeId": format!("filler-{index}") }).to_string())
            .expect("pokeStart");
    }

    // The abandoned buffer is gone, so its late pokeEnd is a no-op.
    client
        .handle_frame(&json!({ "type": "pokeEnd", "pokeId": "stale" }).to_string())
        .expect("pokeEnd");

    assert!(
        delivered.lock().expect("delivered").is_empty(),
        "the ghost row of an evicted poke must never reach the view"
    );

    // ...and eviction is oldest-first, not a blanket drop: a live poke still applies.
    let newest = format!("filler-{}", MAX_PENDING_POKES - 1);

    client
        .handle_frame(
            &json!({
                "type": "pokePart",
                "pokeId": newest,
                "shapeId": "shape_1",
                "rowsPatch": [{ "op": "insert", "key": "m1", "value": "kept" }],
            })
            .to_string(),
        )
        .expect("pokePart");
    client
        .handle_frame(&json!({ "type": "pokeEnd", "pokeId": newest }).to_string())
        .expect("pokeEnd");

    let delivered = delivered.lock().expect("delivered");

    assert_eq!(delivered.len(), 1, "the newest buffer must survive and apply");
    assert_eq!(delivered[0], vec![WireValue::String("kept".into())]);
}

/// Records every `on_rows` delivery and every `on_error` code of one shape.
type ShapeRecorders = (Arc<Mutex<Vec<Vec<WireValue>>>>, Arc<Mutex<Vec<Option<String>>>>);

/// A client subscribed to `roomMessages` (the fixtures' `shape_1`), with the
/// frames it sends and the shape's callbacks recorded.
fn shape_client() -> (Client, Arc<Mutex<Vec<Value>>>, ShapeRecorders) {
    let mut client = Client::new("https://app.example", None);
    let sent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let outbound = Arc::clone(&sent);
    let rows: Arc<Mutex<Vec<Vec<WireValue>>>> = Arc::new(Mutex::new(Vec::new()));
    let errors: Arc<Mutex<Vec<Option<String>>>> = Arc::new(Mutex::new(Vec::new()));
    let (rows_handle, errors_handle) = (Arc::clone(&rows), Arc::clone(&errors));

    client.attach_socket(Box::new(move |frame| outbound.lock().expect("sent").push(frame.clone())), None);
    client.subscribe_shape(
        "roomMessages",
        Some(WireValue::Object(vec![("room".into(), WireValue::String("general".into()))])),
        Some(Box::new(move |delivered| {
            rows_handle.lock().expect("rows").push(delivered.iter().copied().cloned().collect())
        })),
        Some(Box::new(move |error| errors_handle.lock().expect("errors").push(error.code.clone()))),
    );

    (client, sent, (rows, errors))
}

fn deliver(client: &mut Client, frames: &Value) {
    for frame in frames.as_array().expect("frames") {
        client.handle_frame(&frame.to_string()).expect("a frame must never fail handle_frame");
    }
}

/// The frames `resend_subscriptions` sends now, keyed by type.
fn resent(client: &mut Client, sent: &Arc<Mutex<Vec<Value>>>, kind: &str) -> Value {
    sent.lock().expect("sent").clear();
    client.resend_subscriptions().expect("resend");

    let frames = sent.lock().expect("sent");

    frames.iter().find(|frame| frame["type"] == json!(kind)).cloned().expect("a resent frame")
}

/// What the shape view holds, observed the only way a consumer can: an empty
/// follow-up poke re-delivers the whole view.
fn shape_view(client: &mut Client, rows: &Arc<Mutex<Vec<Vec<WireValue>>>>) -> Value {
    deliver(
        client,
        &json!([
            { "type": "pokeStart", "pokeId": "probe" },
            { "type": "pokePart", "pokeId": "probe", "shapeId": "shape_1", "rowsPatch": [] },
            { "type": "pokeEnd", "pokeId": "probe" },
        ]),
    );

    let delivered = rows.lock().expect("rows").last().cloned().expect("the probe delivers the view");

    encode_wire(&WireValue::Array(delivered)).expect("encode")
}

/// A poke is applied WHOLE or not at all, per shape: a row the codec refuses
/// leaves the view, its checkpoint and its epoch untouched and reaches the
/// shape's error callback — never `handle_frame`'s caller, whose read loop it
/// would end.
fn shape_poke_with_undecodable_row_is_refused_whole() {
    let document = fixture("ws-frames.json");
    let shape = &document["shape"];
    let (mut client, sent, (rows, errors)) = shape_client();

    deliver(&mut client, &shape["pokeSequence"]);
    rows.lock().expect("rows").clear();
    deliver(&mut client, &shape["undecodableRowPokeSequence"]);

    assert!(rows.lock().expect("rows").is_empty(), "no rows callback fires for the refused poke");
    assert_eq!(
        *errors.lock().expect("errors"),
        vec![shape["undecodableRowErrorCode"].as_str().map(str::to_string)],
        "the shape's error callback hears it once"
    );

    let frame = resent(&mut client, &sent, "shape_subscribe");

    assert_eq!(
        frame["sinceCheckpoint"], shape["undecodableRowResendCheckpoint"],
        "the checkpoint did not advance"
    );
    assert_eq!(frame["sinceEpoch"], json!("e1"));
    assert_eq!(
        canonical(&shape_view(&mut client, &rows)),
        canonical(&shape["expectedRows"]),
        "the view is untouched"
    );

    // The server believes it delivered the refused rows, so the next poke is
    // based on checkpoint 12 while the view is at 5: a gap. The view is dropped,
    // its callbacks told `[]`, the ops skipped, and a COLD re-subscribe sent.
    rows.lock().expect("rows").clear();
    sent.lock().expect("sent").clear();
    deliver(&mut client, &shape["gapPokeSequence"]);

    let told: Vec<Value> = rows
        .lock()
        .expect("rows")
        .iter()
        .map(|delivered| encode_wire(&WireValue::Array(delivered.clone())).expect("encode"))
        .collect();

    assert_eq!(told, vec![shape["gapExpectedRows"].clone()], "the callbacks are told the view emptied");

    let resubscribes: Vec<Value> = sent
        .lock()
        .expect("sent")
        .iter()
        .filter(|frame| frame["type"] == json!("shape_subscribe"))
        .cloned()
        .collect();

    assert_eq!(resubscribes.len(), 1, "a re-seed is requested at once");
    assert_eq!(resubscribes[0]["id"], json!("shape_1"));
    assert!(
        resubscribes[0].get("sinceCheckpoint").is_none() && resubscribes[0].get("sinceEpoch").is_none(),
        "cold"
    );

    let frame = resent(&mut client, &sent, "shape_subscribe");

    assert!(
        frame.get("sinceCheckpoint").is_none() && frame.get("sinceEpoch").is_none(),
        "a later resume is cold too"
    );
    assert_eq!(shape_view(&mut client, &rows), shape["gapExpectedRows"], "the gap's ops were skipped");

    // The counterweight: a poke based on the checkpoint the view IS at applies.
    let (mut client, sent, (rows, _errors)) = shape_client();

    deliver(&mut client, &shape["pokeSequence"]);
    sent.lock().expect("sent").clear();
    deliver(&mut client, &shape["contiguousPokeSequence"]);

    let delivered = rows.lock().expect("rows").last().cloned().expect("delivered");

    assert_eq!(
        canonical(&encode_wire(&WireValue::Array(delivered)).expect("encode")),
        canonical(&shape["contiguousExpectedRows"]),
        "a contiguous poke applies"
    );
    assert!(sent.lock().expect("sent").is_empty(), "and re-seeds nothing");
}

/// Frames shaped like no server frame are ignored: none may fail
/// `handle_frame` or panic, and none may touch the live subscription.
fn malformed_frames_are_ignored_without_raising() {
    let document = fixture("ws-frames.json");
    let case = &document["malformedFrames"];
    let mut client = Client::new("https://app.example", None);
    let sent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let outbound = Arc::clone(&sent);
    let touched = Arc::new(Mutex::new(0_usize));
    let (on_data, on_error) = (Arc::clone(&touched), Arc::clone(&touched));

    client.attach_socket(Box::new(move |frame| outbound.lock().expect("sent").push(frame.clone())), None);
    client.subscribe(
        "messages:list",
        WireValue::Object(Vec::new()),
        Some(Box::new(move |_value| *on_data.lock().expect("touched") += 1)),
        Some(Box::new(move |_error| *on_error.lock().expect("touched") += 1)),
    );
    client.handle_frame(&case["setupFrame"].to_string()).expect("setup frame");
    *touched.lock().expect("touched") = 0;

    for frame in case["frames"].as_array().expect("frames") {
        if let Err(error) = client.handle_frame(&frame.to_string()) {
            panic!("{frame} must be ignored, not fail handle_frame: {error}");
        }
    }

    assert_eq!(*touched.lock().expect("touched"), 0, "no malformed frame reaches sub_1's callbacks");

    let frame = resent(&mut client, &sent, "subscribe");

    assert_eq!(
        frame["query"]["sinceSeq"], case["resendSinceSeq"],
        "a non-integer cursor never replaces the tracked one"
    );
    assert_eq!(frame["query"]["sinceEpoch"], case["resendSinceEpoch"]);
}

/// A response the call cannot read a result or an error envelope out of fails
/// with this SDK's own coded error, never a bare transport string or a silent
/// null result.
fn rpc_unreadable_success_body_raises_sdk_error() {
    let document = fixture("rpc.json");
    let answering = |status: u16, body: &str| {
        let body = body.as_bytes().to_vec();

        Client::new("https://app.example", Some(Box::new(move |_url, _headers, _body| Ok((status, body.clone())))))
    };

    for case in document["unreadableSuccessBody"].as_array().expect("unreadableSuccessBody") {
        let name = case["name"].as_str().unwrap_or("?");
        let client = answering(case["status"].as_u64().expect("status") as u16, case["rawBody"].as_str().expect("rawBody"));
        let args = WireValue::Object(Vec::new());

        for (verb, outcome) in [
            ("query", client.query("messages:list", &args, None)),
            ("mutation", client.mutation("messages:send", &args, None, None)),
            ("action", client.action("messages:notify", &args, None)),
        ] {
            match outcome {
                Err(ClientError::Api(error)) => assert_eq!(error.code, case["code"].as_str().expect("code"), "{name} ({verb})"),
                other => panic!("{name} ({verb}): expected the SDK's coded error, got {other:?}"),
            }
        }
    }

    // `{}` is how a function returning nothing is answered.
    assert_eq!(
        answering(200, "{}").query("messages:list", &WireValue::Object(Vec::new()), None).expect("void"),
        WireValue::Null
    );
}

/// `close()` ends every stream: the consumer iterating one drains what was
/// delivered and then sees the channel close, rather than blocking forever.
fn subscription_stream_ends_on_close() {
    use std::sync::mpsc::RecvTimeoutError;
    use std::time::Duration;

    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let (events, id) = client.watch("messages:list", WireValue::Object(Vec::new()), None);

    client
        .handle_frame(&json!({ "type": "data", "id": id, "data": 1, "cursor": 1 }).to_string())
        .expect("data frame");
    client.close();

    assert_eq!(
        events.recv_timeout(Duration::from_secs(2)).expect("the delivered value"),
        WatchEvent::Value(WireValue::Number(1.0))
    );
    assert_eq!(
        events.recv_timeout(Duration::from_secs(2)),
        Err(RecvTimeoutError::Disconnected),
        "the stream ENDS on close instead of hanging"
    );
}

/// A change FROM a set identity evicts that identity's session: resume cursors
/// and epochs dropped, shape views emptied and told so. A first sign-in and a
/// re-assertion of the same identity evict nothing.
fn identity_change_evicts_previous_session() {
    let document = fixture("ws-frames.json");
    let case = &document["identityChange"];
    let identity = |value: &Value| value.as_str().map(str::to_string);

    for transition in case["transitions"].as_array().expect("transitions") {
        let label = format!("{} -> {}", transition["from"], transition["to"]);
        let (mut client, sent, (rows, _errors)) = shape_client();

        client.set_identity(identity(&transition["from"])).expect("set");
        client.subscribe("messages:list", WireValue::Object(Vec::new()), None, None);
        client.handle_frame(&case["queryFrame"].to_string()).expect("query frame");
        deliver(&mut client, &document["shape"]["pokeSequence"]);
        rows.lock().expect("rows").clear();

        client.set_identity(identity(&transition["to"])).expect("set");

        let query = resent(&mut client, &sent, "subscribe");
        let shape = resent(&mut client, &sent, "shape_subscribe");

        if transition["evicts"] == json!(true) {
            let evicted = &case["evicted"];

            assert!(query["query"].get("sinceSeq").is_none(), "{label}: the query resubscribes cold");
            assert!(query["query"].get("sinceEpoch").is_none(), "{label}");
            assert!(shape.get("sinceCheckpoint").is_none(), "{label}: the shape resubscribes cold");
            assert!(shape.get("sinceEpoch").is_none(), "{label}");

            let told: Vec<Value> = rows
                .lock()
                .expect("rows")
                .iter()
                .map(|delivered| encode_wire(&WireValue::Array(delivered.clone())).expect("encode"))
                .collect();

            assert_eq!(
                told,
                vec![evicted["shapeCallbackRows"].clone()],
                "{label}: the callbacks are told the view emptied"
            );
            assert_eq!(shape_view(&mut client, &rows), evicted["shapeRows"], "{label}: the view is empty");
        } else {
            let retained = &case["retained"];

            assert_eq!(query["query"]["sinceSeq"], retained["sinceSeq"], "{label}");
            assert_eq!(query["query"]["sinceEpoch"], retained["sinceEpoch"], "{label}");
            assert_eq!(shape["sinceCheckpoint"], retained["sinceCheckpoint"], "{label}");
            assert!(rows.lock().expect("rows").is_empty(), "{label}: nothing was evicted, so nobody is told");
            assert_eq!(
                shape_view(&mut client, &rows).as_array().expect("rows").len() as u64,
                retained["shapeRowCount"].as_u64().expect("count"),
                "{label}"
            );
        }
    }

    token_change_without_identity_evicts_previous_session(&document);
}

/// A session is evicted when its identity changes or it is signed out. A refresh
/// for the same identity keeps it, and a first sign-in evicts nothing.
fn token_change_without_identity_evicts_previous_session(document: &Value) {
    let case = &document["identityChange"];
    let transitions = [
        // (identity before, token before, identity after, token after, evicts)
        (Some("user-a"), Some("token-a"), Some("user-b"), Some("token-b"), true),
        (Some("user-a"), Some("token-a"), Some("user-a"), Some("token-b"), false),
        (Some("user-a"), Some("token-a"), None, None, true),
        (None, None, Some("user-a"), Some("token-a"), false),
        (Some("user-a"), Some("token-a"), Some("user-a"), Some("token-a"), false),
    ];

    for (before_identity, before_token, after_identity, after_token, evicts) in transitions {
        let label = format!("{before_identity:?} -> {after_identity:?} (token {after_token:?})");
        let (mut client, sent, (_rows, _errors)) = shape_client();

        client.set_identity(before_identity.map(str::to_string)).expect("set");
        set_token(&mut client, before_token);
        client.subscribe("messages:list", WireValue::Object(Vec::new()), None, None);
        client.handle_frame(&case["queryFrame"].to_string()).expect("query frame");
        deliver(&mut client, &document["shape"]["pokeSequence"]);

        if after_token.is_none() {
            set_token(&mut client, None);
            client.set_identity(after_identity.map(str::to_string)).expect("set");
        } else {
            client.set_identity(after_identity.map(str::to_string)).expect("set");
            set_token(&mut client, after_token);
        }

        let query = resent(&mut client, &sent, "subscribe");
        let shape = resent(&mut client, &sent, "shape_subscribe");

        assert_eq!(query["query"].get("sinceSeq").is_none(), evicts, "{label}: query");
        assert_eq!(shape.get("sinceCheckpoint").is_none(), evicts, "{label}: shape");
    }
}

fn set_token(client: &mut Client, token: Option<&str>) {
    client.set_auth_token(token.map(str::to_string)).expect("set");
}

/// The bearer token never reaches a printed value. `Debug` is Rust's one
/// standard "print this value" facility (`Client` has no `Display`), in both
/// its compact and its pretty form.
fn auth_token_redacted_when_printed() {
    const TOKEN: &str = "lunora-secret-7f3a9c";

    let mut client = Client::new("https://app.example", None);

    client.set_identity(Some("user-1".to_string())).expect("identity");
    client.set_auth_token(Some(TOKEN.to_string())).expect("set");

    for printed in [format!("{client:?}"), format!("{client:#?}")] {
        assert!(!printed.contains(TOKEN), "the token leaked: {printed}");
        assert!(printed.contains("https://app.example"), "and the rest still prints: {printed}");
    }
}

/// The topology every real consumer has: a socket read loop on one thread and
/// application code subscribing on others.
///
/// Rust reaches this differently from the sibling ports. They hold an internal
/// lock because nothing stops two threads entering the client at once; here every
/// mutating method takes `&mut self`, so that is a COMPILE error and sharing goes
/// through the caller's `Arc<Mutex<Client>>`. What this asserts is that the
/// arrangement is actually available — `Client` has to be `Send` for it, and it
/// was not until the injected callbacks gained that bound.
///
/// The assertion is the surviving subscription COUNT, as in the Go, Swift, Java
/// and Kotlin suites: a lost `next_id += 1` silently forgets a live subscription.
/// It cannot be lost here, and that is the point — the test is a standing witness
/// that nothing has been added to `Client` (an interior-mutability field, a
/// `static`, an `unsafe` cell) that would make the compiler stop enforcing it.
#[test]
fn concurrent_subscribe_and_handle_frame() {
    const THREADS: usize = 4;
    const PER_THREAD: usize = 250;

    let client = Arc::new(Mutex::new(Client::new("https://app.example", None)));

    client.lock().expect("client").attach_socket(Box::new(|_frame| {}), None);

    let workers: Vec<_> = (0..THREADS)
        .map(|_| {
            let shared = Arc::clone(&client);

            thread::spawn(move || {
                for _ in 0..PER_THREAD {
                    shared
                        .lock()
                        .expect("client")
                        .subscribe("messages:list", WireValue::Object(Vec::new()), Some(Box::new(|_value| {})), None);
                }
            })
        })
        .collect();

    let reader = {
        let shared = Arc::clone(&client);

        thread::spawn(move || {
            for cursor in 0..THREADS * PER_THREAD {
                let frame = format!(r#"{{"type":"data","id":"sub_1","data":1,"cursor":{cursor}}}"#);

                shared.lock().expect("client").handle_frame(&frame).expect("handle");
            }
        })
    };

    for worker in workers {
        worker.join().expect("worker");
    }

    reader.join().expect("reader");

    // Attached only now, so the count below sees resend frames alone.
    let resent = Arc::new(Mutex::new(Vec::<String>::new()));
    let recorder = Arc::clone(&resent);
    let mut guard = client.lock().expect("client");

    guard.attach_socket(
        Box::new(move |frame| {
            if frame["type"] == json!("subscribe") {
                recorder.lock().expect("resent").push(frame["id"].as_str().expect("id").to_string());
            }
        }),
        None,
    );
    guard.resend_subscriptions().expect("resend");

    // The resend is paced, so each re-sent subscribe is answered to let the next one out.
    let mut answered = 0;

    while answered < resent.lock().expect("resent").len() {
        let id = resent.lock().expect("resent")[answered].clone();

        guard.handle_frame(&format!(r#"{{"type":"ack","id":"{id}"}}"#)).expect("ack");
        answered += 1;
    }

    assert_eq!(
        resent.lock().expect("resent").len(),
        THREADS * PER_THREAD,
        "every concurrent subscribe survived with a distinct id"
    );
}

/// `from_model_json` must drop a null ONLY where the generated call site says the
/// schema made the property optional.
///
/// Not in the shared manifest: it asserts how a GENERATED MODEL reaches the wire,
/// which is this port's own concern rather than a frame every SDK must agree on.
/// The pairing it protects is the one no blanket rule can get right — an unset
/// `v.optional()` must be an absent key, a required `v.nullable()` must be a
/// present null.
#[test]
fn from_model_json_prunes_only_optional_paths() {
    let model = json!({
        "id": "r1",
        "limit": Value::Null,
        "nickname": Value::Null,
        "tags": { "a": Value::Null },
        "rows": [{ "note": Value::Null, "tag": Value::Null }],
    });

    let wire = from_model_json(&model, &[&["limit"][..], &["rows", "*", "tag"][..]]);
    let encoded = encode_wire(&wire).expect("encode");

    // The optional field is gone; the required nullable is present holding null.
    assert_eq!(encoded["nickname"], Value::Null);
    assert!(encoded.get("limit").is_none(), "an unset optional must be an absent key");

    // A null inside a RECORD is a value the caller chose, and no path lists it.
    assert_eq!(encoded["tags"]["a"], Value::Null);

    // Inside an array element, the starred path prunes and the sibling survives.
    assert!(encoded["rows"][0].get("tag").is_none(), "a starred optional path prunes inside an array");
    assert_eq!(encoded["rows"][0]["note"], Value::Null);
}

/// An empty path list must change nothing — the shape a function with no optional
/// arguments generates.
#[test]
fn from_model_json_with_no_paths_keeps_every_null() {
    let model = json!({ "id": "r1", "nickname": Value::Null });
    let encoded = encode_wire(&from_model_json(&model, &[])).expect("encode");

    assert_eq!(encoded["nickname"], Value::Null);
    assert_eq!(encoded["id"], json!("r1"));
}

/// A path must match a run of keys, not a key anywhere: `["a"]` is not `["b","a"]`.
#[test]
fn from_model_json_matches_whole_paths() {
    let model = json!({ "outer": { "limit": Value::Null }, "limit": Value::Null });
    let encoded = encode_wire(&from_model_json(&model, &[&["limit"][..]])).expect("encode");

    assert!(encoded.get("limit").is_none(), "the top-level path prunes");
    assert_eq!(encoded["outer"]["limit"], Value::Null, "the same key one level down is a different path");
}

// The session credential must never ride the socket URL: not on the first open,
// not on a reconnect, and not when the value comes from a provider re-resolved
// on every open. The URL is built from the ticket alone; the session is read only
// into the connect frame.
#[test]
fn session_credential_never_rides_the_url() {
    const SESSION: &str = "sess-secret-123";
    // The URL percent-encodes the hyphens, so a leak can show up in either form.
    const SESSION_ENCODED: &str = "sess%2Dsecret%2D123";

    let client = Client::new("https://app.example", None);
    let leaks = |url: &str| url.contains(SESSION) || url.contains(SESSION_ENCODED);
    let mut resolved = 0;
    // `provider` stands in for an app-supplied resolver, called fresh on every open.
    let mut provider = || {
        resolved += 1;
        SESSION
    };

    for open in 0..3 {
        let session = provider();

        assert!(
            !leaks(&client.ws_url(Some("tenant_a"), Some("ticket-abc"))),
            "open {open}: the URL carries the session credential"
        );
        assert!(!leaks(&client.ws_url(None, None)), "open {open}: the bare URL carries the session credential");
        assert_eq!(
            build_connect_frame(Some("client-test"), None, Some(session))["token"],
            json!(SESSION),
            "open {open}: connect token"
        );
    }

    assert_eq!(resolved, 3, "the provider resolves once per open");
}

// The six socket cases run as ordinary tests too, so a failure names its test
// without the manifest. The manifest arms above dispatch the same functions once
// the manifest requires them.
#[test]
fn connect_frame_first_and_carries_session_token() {
    socket_cases::connect_frame_first_and_carries_session_token();
}

#[test]
fn ws_url_carries_only_the_admin_ticket() {
    socket_cases::ws_url_carries_only_the_admin_ticket();
}

#[test]
fn attach_socket_carries_connection_context() {
    socket_cases::attach_socket_carries_connection_context();
}

#[test]
fn close_codes_drive_token_expiry() {
    socket_cases::close_codes_drive_token_expiry();
}

#[test]
fn whisper_frames_join_send_and_deliver() {
    socket_cases::whisper_frames_join_send_and_deliver();
}

#[test]
fn whisper_topics_rejoin_after_reconnect() {
    socket_cases::whisper_topics_rejoin_after_reconnect();
}

#[test]
fn closed_client_does_not_rejoin_rooms() {
    socket_cases::closed_client_does_not_rejoin_rooms();
}

#[test]
fn a_topic_refusal_reaches_only_that_topics_on_error() {
    socket_cases::a_topic_refusal_reaches_only_that_topics_on_error();
}

#[test]
fn a_topic_refusal_reaches_a_later_listener_until_the_topic_is_left() {
    socket_cases::a_topic_refusal_reaches_a_later_listener_until_the_topic_is_left();
}

#[test]
fn the_topic_cap_refusal_reaches_every_topic_until_it_is_left() {
    socket_cases::the_topic_cap_refusal_reaches_every_topic_until_it_is_left();
}

#[test]
fn a_refusal_read_from_a_replaced_socket_reaches_nobody() {
    socket_cases::a_refusal_read_from_a_replaced_socket_reaches_nobody();
}

#[test]
fn only_not_implemented_is_a_topic_verdict() {
    socket_cases::only_not_implemented_is_a_topic_verdict();
}

#[test]
fn a_late_listener_whose_on_error_panics_leaves_no_registration() {
    socket_cases::a_late_listener_whose_on_error_panics_leaves_no_registration();
}

#[test]
fn re_subscribes_once_cold_at_the_hint() {
    retry_cases::re_subscribes_once_cold_at_the_hint();
}

#[test]
fn the_error_still_reaches_the_handler() {
    retry_cases::the_error_still_reaches_the_handler();
}

#[test]
fn a_later_hint_replaces_the_pending_one() {
    retry_cases::a_later_hint_replaces_the_pending_one();
}

#[test]
fn each_cancel_frame_cancels() {
    retry_cases::each_cancel_frame_cancels();
}

#[test]
fn no_retry_frames_schedule_nothing() {
    retry_cases::no_retry_frames_schedule_nothing();
}

#[test]
fn unsubscribe_cancels() {
    retry_cases::unsubscribe_cancels();
}

#[test]
fn detach_cancels() {
    retry_cases::detach_cancels();
}

#[test]
fn attach_cancels() {
    retry_cases::attach_cancels();
}

#[test]
fn a_hint_after_detach_or_close_schedules_nothing() {
    retry_cases::a_hint_after_detach_or_close_schedules_nothing();
}

#[test]
fn close_cancels() {
    retry_cases::close_cancels();
}

#[test]
fn the_hint_is_clamped() {
    retry_cases::the_hint_is_clamped();
}

#[test]
fn a_data_frame_that_cannot_be_applied_keeps_the_retry() {
    retry_cases::a_data_frame_that_cannot_be_applied_keeps_the_retry();
}

#[test]
fn a_settled_that_cuts_off_a_run_keeps_the_retry() {
    retry_cases::a_settled_that_cuts_off_a_run_keeps_the_retry();
}

#[test]
fn a_cold_retry_forgets_the_confirmed_cursor() {
    retry_cases::a_cold_retry_forgets_the_confirmed_cursor();
}

#[test]
fn a_slow_error_handler_does_not_push_the_retry_later() {
    retry_cases::a_slow_error_handler_does_not_push_the_retry_later();
}

#[test]
fn only_the_window_goes_out_until_a_reply_arrives() {
    resubscribe_cases::only_the_window_goes_out_until_a_reply_arrives();
}

#[test]
fn any_frame_bearing_the_id_lets_the_next_one_out() {
    resubscribe_cases::any_frame_bearing_the_id_lets_the_next_one_out();
}

#[test]
fn every_subscription_goes_out_exactly_once() {
    resubscribe_cases::every_subscription_goes_out_exactly_once();
}

#[test]
fn an_unsubscribe_skips_a_queued_one_and_frees_an_outstanding_one() {
    resubscribe_cases::an_unsubscribe_skips_a_queued_one_and_frees_an_outstanding_one();
}

#[test]
fn an_unanswered_one_stops_holding_its_slot_after_the_timeout() {
    resubscribe_cases::an_unanswered_one_stops_holding_its_slot_after_the_timeout();
}

#[test]
fn a_late_timer_dates_the_next_slots_from_when_it_ran() {
    resubscribe_cases::a_late_timer_dates_the_next_slots_from_when_it_ran();
}

#[test]
fn a_reconnect_mid_drain_starts_a_fresh_window() {
    resubscribe_cases::a_reconnect_mid_drain_starts_a_fresh_window();
}

#[test]
fn a_queued_one_carries_the_cursor_it_has_when_it_goes_out() {
    resubscribe_cases::a_queued_one_carries_the_cursor_it_has_when_it_goes_out();
}

#[test]
fn shape_subscriptions_are_not_paced() {
    resubscribe_cases::shape_subscriptions_are_not_paced();
}

#[test]
fn frame_replay_matches_reference() {
    frame_replay_cases::frame_replay_matches_reference();
}
