//! The socket session and whisper cases, against `protocol/fixtures/ws-frames.json`.
//!
//! Plain functions, dispatched from the manifest arms in `conformance.rs` and
//! wrapped in `#[test]` there, so each runs on its own and under the manifest.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use lunora::client::{
    build_connect_frame, build_whisper_frame, build_whisper_subscribe_frame, build_whisper_unsubscribe_frame, Client, ErrorHandler, FrameSender,
    SubscriptionError,
};
use lunora::wire::{encode_wire, from_json, WireValue};
use serde_json::{json, Value};

use crate::{canonical, fixture, wire_text, with_page_delta};

/// The session credential the goldens carry as `token`.
const SESSION: &str = "session-token";

/// The RPC bearer. It must never reach `connect` or a URL.
const BEARER: &str = "bearer-secret";

/// Whether `url` carries `credential`. `ws_url` percent-encodes its values, so a
/// leak shows up with each hyphen spelled `%2D`; a raw-only check would pass.
fn carries(url: &str, credential: &str) -> bool {
    url.contains(credential) || url.contains(&credential.replace('-', "%2D"))
}

/// A sender that records every frame, in order.
fn recording_sender(sent: &Arc<Mutex<Vec<Value>>>) -> FrameSender {
    let outbound = Arc::clone(sent);

    Box::new(move |frame| outbound.lock().expect("sent").push(frame.clone()))
}

fn take(sent: &Arc<Mutex<Vec<Value>>>) -> Vec<Value> {
    std::mem::take(&mut *sent.lock().expect("sent"))
}

/// Connect is the first frame of every open, and subscriptions follow it. The
/// session credential rides `connect.token` only; the RPC bearer rides nothing.
pub fn connect_frame_first_and_carries_session_token() {
    let document = fixture("ws-frames.json");
    let frames = &document["clientFrames"];
    let args = WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]);

    let sent = Arc::new(Mutex::new(Vec::new()));
    let mut client = Client::new("https://app.example", None);

    client.client_id = "client-test".to_string();
    client.set_identity(Some("user-1".to_string())).expect("identity");
    client.set_auth_token(Some(BEARER.to_string())).expect("set");
    client.subscribe("messages:list", args, None, None);
    client.set_session_token(Some(SESSION.to_string()));
    client.attach_socket(recording_sender(&sent), None);
    client.resend_subscriptions().expect("resend");

    let opened = take(&sent);

    assert_eq!(opened[0]["type"], json!("connect"), "connect is the first frame");
    assert_eq!(opened[1]["type"], json!("subscribe"), "the subscription follows connect");
    assert_eq!(
        canonical(&opened[0]),
        canonical(&with_page_delta(&frames["connect-with-token"])),
        "connect carries the session token"
    );
    assert!(!wire_text(&opened[0]).contains(BEARER), "the RPC bearer never reaches connect");
    let url = client.ws_url(Some("tenant_a"), None);

    assert!(
        !carries(&url, SESSION) && !carries(&url, BEARER),
        "no credential rides the URL after attach: {url}"
    );

    let mut bare = Client::new("https://app.example", None);

    bare.client_id = "client-test".to_string();
    bare.attach_socket(recording_sender(&sent), None);

    let unauthenticated = take(&sent);

    assert!(unauthenticated[0].get("token").is_none(), "no session credential means no token key");
    assert_eq!(canonical(&unauthenticated[0]), canonical(&with_page_delta(&frames["connect"])));

    assert_eq!(
        canonical(&build_connect_frame(Some("client-test"), Some(&json!({ "roomId": "general" })), Some(SESSION))),
        canonical(&with_page_delta(&frames["connect-with-token-and-context"])),
        "the builder matches the token-and-context golden"
    );
}

/// The socket URL carries the admin ticket and nothing else.
pub fn ws_url_carries_only_the_admin_ticket() {
    let mut client = Client::new("https://app.example", None);

    client.set_identity(Some("user-1".to_string())).expect("identity");
    client.set_auth_token(Some(BEARER.to_string())).expect("set");
    client.set_session_token(Some(SESSION.to_string()));

    let url = client.ws_url(Some("tenant_a"), Some("ticket-abc"));

    assert_eq!(url.matches("token=").count(), 1, "exactly one token parameter in {url}");
    assert!(url.ends_with("&token=ticket%2Dabc"), "the ticket is the token, hyphen encoded: {url}");
    assert!(!carries(&url, SESSION) && !carries(&url, BEARER), "no credential rides the URL: {url}");
    assert!(!client.ws_url(None, None).contains("token="), "no ticket means no token parameter");
}

/// A connection context rides `connect` when given, and is omitted otherwise.
pub fn attach_socket_carries_connection_context() {
    let document = fixture("ws-frames.json");
    let frames = &document["clientFrames"];
    let context = json!({ "roomId": "general" });
    let sent = Arc::new(Mutex::new(Vec::new()));

    let mut with_context = Client::new("https://app.example", None);

    with_context.client_id = "client-test".to_string();
    with_context.attach_socket(recording_sender(&sent), Some(&context));

    assert_eq!(canonical(&take(&sent)[0]), canonical(&with_page_delta(&frames["connect-with-context"])));

    let mut without_context = Client::new("https://app.example", None);

    without_context.client_id = "client-test".to_string();
    without_context.attach_socket(recording_sender(&sent), None);

    let connect = take(&sent)[0].clone();

    assert!(connect.get("context").is_none(), "no context means no context key");
    assert_eq!(canonical(&connect), canonical(&with_page_delta(&frames["connect"])));
}

/// Every close sequence in the fixture, driven through this port's own calls.
pub fn close_codes_drive_token_expiry() {
    let document = fixture("ws-frames.json");
    let cases = document["closeSequences"]["cases"].as_array().expect("closeSequences.cases");

    for case in cases {
        let name = case["name"].as_str().expect("case name");
        let mut client = Client::new("https://app.example", None);
        let expired = Arc::new(AtomicUsize::new(0));
        let errors = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&expired);

        client.on_token_expired(Box::new(move || {
            counter.fetch_add(1, Ordering::SeqCst);
        }));

        let subscription_errors = Arc::clone(&errors);
        let id = client.subscribe(
            "messages:list",
            WireValue::Object(Vec::new()),
            None,
            Some(Box::new(move |_error| {
                subscription_errors.fetch_add(1, Ordering::SeqCst);
            })),
        );

        assert_eq!(id, "sub_1", "{name}: the case registers sub_1");

        let mut credentials = 0;

        for step in case["steps"].as_array().expect("steps") {
            if step.get("attach") == Some(&json!(true)) {
                client.attach_socket(Box::new(|_frame| {}), None);
            } else if let Some(close) = step.get("close") {
                let code = u16::try_from(close["code"].as_u64().expect("close code")).expect("close code fits u16");

                client.detach_socket(Some(code), close["reason"].as_str());
            } else if let Some(frame) = step.get("frame") {
                client
                    .handle_frame(&frame.to_string())
                    .unwrap_or_else(|error| panic!("{name}: frame failed: {error}"));
            } else if step.get("credentialChange") == Some(&json!(true)) {
                credentials += 1;
                client.set_session_token(Some(format!("rotated-{credentials}")));
            } else {
                panic!("{name}: unknown step {step}");
            }
        }

        assert_eq!(
            expired.load(Ordering::SeqCst),
            case["tokenExpiredNotifications"].as_u64().expect("tokenExpiredNotifications") as usize,
            "{name}: tokenExpiredNotifications"
        );

        if let Some(expected) = case.get("subscriptionErrors") {
            assert_eq!(
                errors.load(Ordering::SeqCst),
                expected.as_u64().expect("subscriptionErrors") as usize,
                "{name}: subscriptionErrors"
            );
        }
    }
}

/// The whisper frame builders match the goldens, and a delivered frame reaches
/// only its own topic's listeners.
pub fn whisper_frames_join_send_and_deliver() {
    let document = fixture("ws-frames.json");
    let frames = &document["clientFrames"];
    let whisper = &document["whisperFrames"];

    assert_eq!(
        canonical(&build_whisper_subscribe_frame("room:general")),
        canonical(&frames["whisper-subscribe"])
    );
    assert_eq!(
        canonical(&build_whisper_unsubscribe_frame("room:general")),
        canonical(&frames["whisper-unsubscribe"])
    );

    let data = from_json(&frames["whisper-send"]["data"]);

    assert_eq!(
        canonical(&build_whisper_frame("room:general", &data).expect("whisper encodes")),
        canonical(&frames["whisper-send"])
    );

    for case in whisper["serverFrames"].as_array().expect("serverFrames") {
        let name = case["name"].as_str().expect("case name");
        let mut client = Client::new("https://app.example", None);
        let seen: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));

        // Only `room:general` is joined. A frame on any other topic has no listener,
        // which is what `other_topic_not_delivered` pins.
        let recorder = Arc::clone(&seen);

        client.whisper_subscribe(
            "room:general",
            Box::new(move |value: &WireValue| {
                let encoded = encode_wire(value).expect("a delivered value encodes");

                recorder.lock().expect("seen").push(json!({ "topic": "room:general", "value": encoded }));
            }),
            None,
        );

        client
            .handle_frame(&case["frame"].to_string())
            .unwrap_or_else(|error| panic!("{name}: frame failed: {error}"));

        let delivered = Value::Array(seen.lock().expect("seen").clone());

        assert_eq!(canonical(&delivered), canonical(&case["delivered"]), "{name}");
    }
}

/// Each open rejoins every registered topic straight after `connect`.
/// A closed client forgets its room registrations, so an attach after close joins no topic.
pub fn closed_client_does_not_rejoin_rooms() {
    let sent = Arc::new(Mutex::new(Vec::new()));
    let mut client = Client::new("https://app.example", None);

    client.client_id = "client-test".to_string();
    let _listener = client.whisper_subscribe("room:general", Box::new(|_value: &WireValue| {}), None);
    client.close();
    client.attach_socket(recording_sender(&sent), None);

    let frames = take(&sent);

    assert_eq!(frames.len(), 1, "after close, the attach writes connect and no join");
    assert_eq!(frames[0]["type"], json!("connect"));
}

/// An error handler that records each refusal's code.
fn recording_errors(seen: &Arc<Mutex<Vec<Option<String>>>>) -> ErrorHandler {
    let recorder = Arc::clone(seen);

    Some(Box::new(move |error: &SubscriptionError| {
        recorder.lock().expect("errors").push(error.code.clone())
    }))
}

/// An id-less refusal naming a topic reaches that topic's `on_error` and no other topic's.
pub fn a_topic_refusal_reaches_only_that_topics_on_error() {
    let mut client = Client::new("https://app.example", None);
    let cursors: Arc<Mutex<Vec<SubscriptionError>>> = Arc::new(Mutex::new(Vec::new()));
    let typing = Arc::new(Mutex::new(Vec::new()));
    let recorder = Arc::clone(&cursors);

    client.whisper_subscribe(
        "cursors",
        Box::new(|_value: &WireValue| {}),
        Some(Box::new(move |error: &SubscriptionError| recorder.lock().expect("errors").push(error.clone()))),
    );
    client.whisper_subscribe("typing", Box::new(|_value: &WireValue| {}), recording_errors(&typing));

    let frame = json!({
        "code": "NOT_IMPLEMENTED",
        "error": { "code": "NOT_IMPLEMENTED", "docsUrl": "https://lunora.sh/docs/errors#not_implemented", "message": "unsupported" },
        "topic": "cursors",
        "type": "error"
    });

    client.handle_frame(&frame.to_string()).expect("frame");

    assert_eq!(
        *cursors.lock().expect("errors"),
        vec![SubscriptionError {
            code: Some("NOT_IMPLEMENTED".to_string()),
            message: "unsupported".to_string(),
            docs_url: Some("https://lunora.sh/docs/errors#not_implemented".to_string()),
            ..SubscriptionError::default()
        }]
    );
    assert!(typing.lock().expect("errors").is_empty(), "another topic's refusal reaches no other topic");
}

/// A listener joining a topic the shard already refused hears that refusal once, since it sends
/// no join of its own, and leaving the topic forgets it.
pub fn a_topic_refusal_reaches_a_later_listener_until_the_topic_is_left() {
    let mut client = Client::new("https://app.example", None);
    let first = Arc::new(Mutex::new(Vec::new()));
    let second = Arc::new(Mutex::new(Vec::new()));
    let rejoined = Arc::new(Mutex::new(Vec::new()));
    let refusal = json!({ "code": "NOT_IMPLEMENTED", "error": { "code": "NOT_IMPLEMENTED", "message": "unsupported" }, "topic": "cursors", "type": "error" });

    let leave_first = client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&first));
    client.handle_frame(&refusal.to_string()).expect("frame");
    let leave_second = client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&second));

    let expected = vec![Some("NOT_IMPLEMENTED".to_string())];

    assert_eq!(*first.lock().expect("errors"), expected);
    assert_eq!(*second.lock().expect("errors"), expected, "a later listener hears the topic's refusal once");

    client.whisper_unsubscribe(leave_first);
    client.whisper_unsubscribe(leave_second);

    // The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
    for _ in 0..2 {
        client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&rejoined));
    }

    assert!(rejoined.lock().expect("errors").is_empty(), "a refusal is forgotten once its topic is left");
}

/// The topic-less cap refusal reaches every joined topic, a left topic's `on_error` goes with
/// it, and an id-less error that is not a whisper verdict reaches none.
pub fn the_topic_cap_refusal_reaches_every_topic_until_it_is_left() {
    let mut client = Client::new("https://app.example", None);
    let cursors = Arc::new(Mutex::new(Vec::new()));
    let typing = Arc::new(Mutex::new(Vec::new()));
    let room = Arc::new(Mutex::new(Vec::new()));

    client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&cursors));
    let leave_typing = client.whisper_subscribe("typing", Box::new(|_value: &WireValue| {}), recording_errors(&typing));
    let _room = client.connect_room("general", Box::new(|_value: &WireValue| {}), recording_errors(&room));
    client.whisper_unsubscribe(leave_typing);

    let cap = json!({ "code": "TOO_MANY_WHISPER_TOPICS", "error": { "code": "TOO_MANY_WHISPER_TOPICS", "message": "cap reached" }, "type": "error" });
    let unrelated = json!({ "error": { "code": "INTERNAL", "message": "boom" }, "type": "error" });

    client.handle_frame(&cap.to_string()).expect("frame");
    client.handle_frame(&unrelated.to_string()).expect("frame");

    let expected = vec![Some("TOO_MANY_WHISPER_TOPICS".to_string())];

    assert_eq!(*cursors.lock().expect("errors"), expected);
    assert_eq!(*room.lock().expect("errors"), expected);
    assert!(typing.lock().expect("errors").is_empty(), "a left topic's on_error is gone");
}

/// A refusal read from a socket a later attach has replaced reaches no listener, for either
/// whisper code, and is not kept for one that joins afterwards: the listeners registered by then
/// belong to the replacement, which answers for itself.
pub fn a_refusal_read_from_a_replaced_socket_reaches_nobody() {
    for code in ["NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"] {
        let mut client = Client::new("https://app.example", None);
        let sent = Arc::new(Mutex::new(Vec::new()));
        let heard = Arc::new(Mutex::new(Vec::new()));
        let refusal = json!({ "error": { "code": code, "message": "refused" }, "topic": "cursors", "type": "error" });

        client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&heard));
        let old_socket = client.attach_socket(recording_sender(&sent), None);
        client.attach_socket(recording_sender(&sent), None);
        client.handle_socket_frame(old_socket, &refusal.to_string()).expect("frame");
        client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&heard));

        assert!(heard.lock().expect("errors").is_empty(), "a replaced socket's {code} reaches no listener");
    }
}

/// Only `NOT_IMPLEMENTED` is a verdict on the topic a frame names. The cap refusal reaches every
/// topic even when the frame names one, and is not kept; any other id-less code reaches no
/// whisper `on_error`.
pub fn only_not_implemented_is_a_topic_verdict() {
    let mut client = Client::new("https://app.example", None);
    let cursors = Arc::new(Mutex::new(Vec::new()));
    let typing = Arc::new(Mutex::new(Vec::new()));
    let late = Arc::new(Mutex::new(Vec::new()));
    let internal = json!({ "error": { "code": "INTERNAL", "message": "boom" }, "topic": "cursors", "type": "error" });
    let cap = json!({ "error": { "code": "TOO_MANY_WHISPER_TOPICS", "message": "cap reached" }, "topic": "cursors", "type": "error" });

    client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&cursors));
    client.whisper_subscribe("typing", Box::new(|_value: &WireValue| {}), recording_errors(&typing));
    client.handle_frame(&internal.to_string()).expect("frame");
    client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&late));
    client.handle_frame(&cap.to_string()).expect("frame");
    client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), recording_errors(&late));

    let expected = vec![Some("TOO_MANY_WHISPER_TOPICS".to_string())];

    assert_eq!(*cursors.lock().expect("errors"), expected);
    assert_eq!(*typing.lock().expect("errors"), expected);
    assert_eq!(*late.lock().expect("errors"), expected, "neither code is kept for a later listener");
}

/// A late listener whose `on_error` panics on the replayed refusal unwinds out of
/// `whisper_subscribe` with nothing registered, so it cannot keep the topic joined: removing the
/// original listener still leaves it.
pub fn a_late_listener_whose_on_error_panics_leaves_no_registration() {
    let mut client = Client::new("https://app.example", None);
    let sent = Arc::new(Mutex::new(Vec::new()));
    let refusal = json!({ "code": "NOT_IMPLEMENTED", "error": { "code": "NOT_IMPLEMENTED", "message": "unsupported" }, "topic": "cursors", "type": "error" });

    client.attach_socket(recording_sender(&sent), None);
    let original = client.whisper_subscribe("cursors", Box::new(|_value: &WireValue| {}), None);
    client.handle_frame(&refusal.to_string()).expect("frame");

    let unwound = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        client.whisper_subscribe(
            "cursors",
            Box::new(|_value: &WireValue| {}),
            Some(Box::new(|_error: &SubscriptionError| panic!("application on_error failed"))),
        )
    }));

    assert!(unwound.is_err(), "the on_error panic unwinds out of whisper_subscribe");
    take(&sent);
    client.whisper_unsubscribe(original);

    assert_eq!(take(&sent), vec![json!(build_whisper_unsubscribe_frame("cursors"))], "the topic is left");
}

pub fn whisper_topics_rejoin_after_reconnect() {
    let document = fixture("ws-frames.json");
    let rejoin = document["whisperFrames"]["rejoinOnReconnect"].as_array().expect("rejoinOnReconnect");
    let sent = Arc::new(Mutex::new(Vec::new()));
    let mut client = Client::new("https://app.example", None);

    client.client_id = "client-test".to_string();
    let listener = client.whisper_subscribe("room:general", Box::new(|_value: &WireValue| {}), None);

    for open in 0..2 {
        client.attach_socket(recording_sender(&sent), None);

        let frames = take(&sent);

        assert_eq!(frames.len(), 1 + rejoin.len(), "open {open}: connect plus one join per topic");
        assert_eq!(frames[0]["type"], json!("connect"), "open {open}: connect first");

        for (index, topic) in rejoin.iter().enumerate() {
            assert_eq!(
                canonical(&frames[index + 1]),
                canonical(&build_whisper_subscribe_frame(topic.as_str().expect("topic"))),
                "open {open}"
            );
        }

        client.detach_socket(None, None);
    }

    // Detached, a whisper is refused rather than queued for the next open.
    assert!(!client.whisper("room:general", &WireValue::Null), "a detached client queues no whisper");

    // Removing the last listener on a topic sends one whisper_unsubscribe when attached.
    client.attach_socket(recording_sender(&sent), None);
    take(&sent);
    client.whisper_unsubscribe(listener);

    let left = take(&sent);

    assert_eq!(left.len(), 1, "the last listener's removal sends one frame");
    assert_eq!(canonical(&left[0]), canonical(&build_whisper_unsubscribe_frame("room:general")));
}
