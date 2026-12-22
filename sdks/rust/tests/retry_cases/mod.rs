//! The subscription retry hint, against `subscriptionRetry` and `rateLimitRetry` in `protocol/fixtures/ws-frames.json`.
//!
//! Plain functions, dispatched from `conformance.rs` and wrapped in `#[test]` there. Only the
//! `rateLimitRetry` case is a manifest case: `conformance-cases.json` lists behaviour every port has.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use lunora::client::{Client, FrameSender};
use lunora::wire::WireValue;
use serde_json::{json, Value};

use crate::{fixture, wire_text};

type Sent = Arc<Mutex<Vec<Value>>>;
type Codes = Arc<Mutex<Vec<Option<String>>>>;

fn retry_fixture() -> Value {
    fixture("ws-frames.json")["subscriptionRetry"].clone()
}

/// A sender that records every frame, in order.
fn recording_sender(sent: &Sent) -> FrameSender {
    let outbound = Arc::clone(sent);

    Box::new(move |frame| outbound.lock().expect("sent").push(frame.clone()))
}

fn take(sent: &Sent) -> Vec<Value> {
    std::mem::take(&mut *sent.lock().expect("sent"))
}

fn subscribes(frames: &[Value]) -> Vec<Value> {
    frames.iter().filter(|frame| frame["type"] == json!("subscribe")).cloned().collect()
}

/// An attached client holding one `messages:list` subscription that has received the seed frame.
/// Returns the client, what it sent, the error codes its handler saw, and the subscription id.
fn open() -> (Client, Sent, Codes, String) {
    let retry = retry_fixture();
    let sent: Sent = Arc::new(Mutex::new(Vec::new()));
    let codes: Codes = Arc::new(Mutex::new(Vec::new()));

    let mut client = Client::new("https://app.example", None);
    client.client_id = "client-test".to_string();
    client.attach_socket(recording_sender(&sent), None);

    let args = WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]);
    let recorded = Arc::clone(&codes);
    let id = client.subscribe(
        "messages:list",
        args,
        None,
        Some(Box::new(move |error| recorded.lock().expect("codes").push(error.code.clone()))),
    );

    client.handle_frame(&wire_text(&retry["seedFrame"])).expect("seed frame");
    take(&sent);

    (client, sent, codes, id)
}

pub fn re_subscribes_once_cold_at_the_hint() {
    let retry = retry_fixture();
    let (mut client, sent, _codes, _id) = open();

    let t0 = Instant::now();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let t1 = Instant::now();
    let d = client.next_subscription_retry_at().expect("a retry is pending");

    assert!(
        t0 + Duration::from_secs(5) <= d && d <= t1 + Duration::from_secs(5),
        "deadline is the hint from now"
    );
    assert_eq!(client.retry_due_subscriptions(d - Duration::from_millis(1)).expect("not yet due"), 0);
    assert!(take(&sent).is_empty(), "nothing is sent before the hint has elapsed");

    assert_eq!(client.retry_due_subscriptions(d).expect("due"), 1);
    assert_eq!(take(&sent), vec![retry["retryFrame"].clone()]);

    assert_eq!(client.retry_due_subscriptions(d + Duration::from_secs(60)).expect("fired once"), 0);
    assert!(client.next_subscription_retry_at().is_none());
}

pub fn the_error_still_reaches_the_handler() {
    let retry = retry_fixture();
    let (mut client, _sent, codes, _id) = open();

    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

    assert_eq!(*codes.lock().expect("codes"), vec![Some("SUBSCRIPTION_REFRESH_FAILED".to_string())]);
}

pub fn a_later_hint_replaces_the_pending_one() {
    let retry = retry_fixture();
    let (mut client, sent, _codes, _id) = open();

    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let d1 = client.next_subscription_retry_at().expect("first deadline");
    client.handle_frame(&wire_text(&retry["laterHintFrame"])).expect("later hint frame");
    let d2 = client.next_subscription_retry_at().expect("replaced deadline");

    assert!(d2 > d1, "the later hint is the longer one");
    assert_eq!(
        client.retry_due_subscriptions(d1).expect("earlier deadline"),
        0,
        "the earlier deadline was replaced"
    );
    assert_eq!(client.retry_due_subscriptions(d2).expect("later deadline"), 1);
    assert_eq!(take(&sent), vec![retry["retryFrame"].clone()]);
}

pub fn each_cancel_frame_cancels() {
    let retry = retry_fixture();

    for case in retry["cancelFrames"].as_array().expect("cancel frames") {
        let (mut client, sent, _codes, _id) = open();
        client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

        client.handle_frame(&wire_text(&case["frame"])).expect("cancel frame");

        assert!(client.next_subscription_retry_at().is_none(), "{} cancels the retry", case["name"]);
        assert_eq!(client.retry_due_subscriptions(Instant::now() + Duration::from_secs(3600)).expect("far"), 0);
        assert!(subscribes(&take(&sent)).is_empty(), "{} sends no subscribe", case["name"]);
    }
}

pub fn no_retry_frames_schedule_nothing() {
    let retry = retry_fixture();

    for case in retry["noRetryFrames"].as_array().expect("no-retry frames") {
        let (mut client, sent, _codes, _id) = open();

        client.handle_frame(&wire_text(&case["frame"])).expect("error frame");

        assert!(client.next_subscription_retry_at().is_none(), "{} schedules nothing", case["name"]);
        assert_eq!(client.retry_due_subscriptions(Instant::now() + Duration::from_secs(3600)).expect("far"), 0);
        assert!(subscribes(&take(&sent)).is_empty(), "{} sends no subscribe", case["name"]);
    }
}

pub fn unsubscribe_cancels() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, id) = open();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

    client.unsubscribe(&id);

    assert!(client.next_subscription_retry_at().is_none());
}

pub fn detach_cancels() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, _id) = open();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

    client.detach_socket(None, None);

    assert!(client.next_subscription_retry_at().is_none());
}

pub fn attach_cancels() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, _id) = open();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let second: Sent = Arc::new(Mutex::new(Vec::new()));

    client.attach_socket(recording_sender(&second), None);

    assert!(client.next_subscription_retry_at().is_none());
    assert_eq!(client.retry_due_subscriptions(Instant::now() + Duration::from_secs(3600)).expect("far"), 0);
    assert!(subscribes(&take(&second)).is_empty());
}

pub fn a_hint_after_detach_or_close_schedules_nothing() {
    let retry = retry_fixture();

    let (mut detached, _sent, _codes, _id) = open();
    detached.detach_socket(None, None);
    detached.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    assert!(
        detached.next_subscription_retry_at().is_none(),
        "a hint arriving after detach must not arm a retry"
    );

    let (mut closed, _sent, _codes, _id) = open();
    closed.close();
    closed.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    assert!(
        closed.next_subscription_retry_at().is_none(),
        "a hint arriving after close must not arm a retry"
    );
}

pub fn close_cancels() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, _id) = open();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

    client.close();

    assert!(client.next_subscription_retry_at().is_none());
}

pub fn the_hint_is_clamped() {
    let mut frame = retry_fixture()["hintFrame"].clone();
    frame["error"]["retryAfterMs"] = json!(3_600_000);
    let (mut client, _sent, _codes, _id) = open();

    client.handle_frame(&wire_text(&frame)).expect("hint frame");
    let t1 = Instant::now();
    let d = client.next_subscription_retry_at().expect("a retry is pending");

    assert!(d <= t1 + Duration::from_secs(60), "the server's hint is clamped to the 60s ceiling");
}

pub fn a_data_frame_that_cannot_be_applied_keeps_the_retry() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, id) = open();

    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");

    let refused = format!(
        r#"{{"cursor":13,"data":["{}","bigint","not-a-number"],"id":"{id}","type":"data"}}"#,
        lunora::wire::TAG
    );
    client.handle_frame(&refused).expect("a refused payload must not fail handle_frame");

    assert!(client.next_subscription_retry_at().is_some(), "a frame that was not applied answers nothing");
}

pub fn a_settled_that_cuts_off_a_run_keeps_the_retry() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, id) = open();

    let list = format!(r#"{{"cursor":13,"data":[{{"_id":"m1"}}],"epoch":"e1","id":"{id}","type":"data"}}"#);
    client.handle_frame(&list).expect("list frame");
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let held = format!(r#"{{"delta":{{"key":"m2","op":"insert","row":{{"_id":"m2"}},"table":"messages"}},"id":"{id}","more":true,"type":"delta"}}"#);
    client.handle_frame(&held).expect("held run frame");

    // The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
    let settled = format!(r#"{{"cursor":14,"epoch":"e1","id":"{id}","type":"settled"}}"#);
    client.handle_frame(&settled).expect("settled frame");
    assert!(client.next_subscription_retry_at().is_some(), "a settled that freezes answers nothing");

    // A frozen subscription ignores a resume too, so it answers nothing either.
    let resume = format!(r#"{{"cursor":14,"epoch":"e1","id":"{id}","type":"resume"}}"#);
    client.handle_frame(&resume).expect("resume frame");
    assert!(client.next_subscription_retry_at().is_some(), "an ignored resume answers nothing");
}

pub fn a_cold_retry_forgets_the_confirmed_cursor() {
    let retry = retry_fixture();
    let (mut client, _sent, _codes, id) = open();

    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let d = client.next_subscription_retry_at().expect("a retry is pending");
    client.retry_due_subscriptions(d).expect("due");

    assert_eq!(client.subscription_state(&id).expect("registered").server_cursor, None);
}

pub fn a_slow_error_handler_does_not_push_the_retry_later() {
    let retry = retry_fixture();
    let sent: Sent = Arc::new(Mutex::new(Vec::new()));
    let mut client = Client::new("https://app.example", None);
    client.attach_socket(recording_sender(&sent), None);

    let args = WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]);
    client.subscribe(
        "messages:list",
        args,
        None,
        Some(Box::new(|_error| std::thread::sleep(Duration::from_millis(200)))),
    );
    client.handle_frame(&wire_text(&retry["seedFrame"])).expect("seed frame");

    let t0 = Instant::now();
    client.handle_frame(&wire_text(&retry["hintFrame"])).expect("hint frame");
    let d = client.next_subscription_retry_at().expect("a retry is pending");

    assert!(d < t0 + Duration::from_secs(5) + Duration::from_millis(200), "the hint counts from arrival");
}

// --- A subscribe refused for the socket's frame budget (`rateLimitRetry`) ---

fn limited_fixture() -> Value {
    fixture("ws-frames.json")["rateLimitRetry"].clone()
}

#[derive(Clone, Copy)]
enum Kind {
    Query,
    Shape { resume: bool },
}

/// An attached client holding `sub_1` or `shape_1`, with what it sent cleared and the error
/// codes its handler heard. A resumed shape has applied the shape poke sequence first.
fn open_limited(kind: Kind) -> (Client, Sent, Codes) {
    let sent: Sent = Arc::new(Mutex::new(Vec::new()));
    let codes: Codes = Arc::new(Mutex::new(Vec::new()));
    let recorded = Arc::clone(&codes);
    let on_error: lunora::client::ErrorHandler = Some(Box::new(move |error| recorded.lock().expect("codes").push(error.code.clone())));

    let mut client = Client::new("https://app.example", None);
    client.client_id = "client-test".to_string();
    client.attach_socket(recording_sender(&sent), None);

    match kind {
        Kind::Query => {
            let args = WireValue::Object(vec![("channel".into(), WireValue::String("general".into()))]);

            client.subscribe("messages:list", args, None, on_error);
        }
        Kind::Shape { resume } => {
            let args = WireValue::Object(vec![("room".into(), WireValue::String("general".into()))]);

            client.subscribe_shape("roomMessages", Some(args), None, on_error);

            if resume {
                for frame in fixture("ws-frames.json")["shape"]["pokeSequence"].as_array().expect("poke sequence") {
                    client.handle_frame(&wire_text(frame)).expect("poke frame");
                }
            }
        }
    }

    take(&sent);

    (client, sent, codes)
}

fn refusal(kind: Kind) -> Value {
    let golden = limited_fixture();

    match kind {
        Kind::Query => golden["queryRefusalFrame"].clone(),
        Kind::Shape { .. } => golden["shapeRefusalFrame"].clone(),
    }
}

fn retry_frame(kind: Kind) -> Value {
    let golden = limited_fixture();

    match kind {
        Kind::Query => golden["queryRetryFrame"].clone(),
        Kind::Shape { resume: false } => golden["shapeColdRetryFrame"].clone(),
        Kind::Shape { resume: true } => golden["shapeResumeRetryFrame"].clone(),
    }
}

pub fn a_refused_subscribe_is_re_sent_once_at_the_hint() {
    let golden = limited_fixture();
    let delay = Duration::from_millis(golden["retryAfterMs"].as_u64().expect("retryAfterMs"));

    for kind in [Kind::Query, Kind::Shape { resume: false }, Kind::Shape { resume: true }] {
        let (mut client, sent, codes) = open_limited(kind);

        let t0 = Instant::now();
        client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
        let t1 = Instant::now();
        let d = client.next_subscription_retry_at().expect("the refusal schedules a retry");

        assert_eq!(
            *codes.lock().expect("codes"),
            vec![Some("TOO_MANY_FRAMES".to_string())],
            "the refusal still reaches the handler"
        );
        assert!(t0 + delay <= d && d <= t1 + delay, "deadline is the hint from now");
        assert_eq!(client.retry_due_subscriptions(d - Duration::from_millis(1)).expect("not yet due"), 0);
        assert!(take(&sent).is_empty(), "nothing is sent before the hint has elapsed");

        assert_eq!(client.retry_due_subscriptions(d).expect("due"), 1);
        assert_eq!(take(&sent), vec![retry_frame(kind)]);
        assert_eq!(client.retry_due_subscriptions(d + Duration::from_secs(60)).expect("fired once"), 0);
        assert!(client.next_subscription_retry_at().is_none());
    }
}

pub fn the_retries_are_bounded_and_the_last_refusal_stays_reported() {
    let attempts = limited_fixture()["maxAttempts"].as_u64().expect("maxAttempts") as usize;

    for kind in [Kind::Query, Kind::Shape { resume: false }] {
        let (mut client, sent, codes) = open_limited(kind);

        for _ in 0..attempts {
            client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
            let d = client.next_subscription_retry_at().expect("a refusal within the bound schedules a retry");

            assert_eq!(client.retry_due_subscriptions(d).expect("due"), 1);
        }

        assert_eq!(take(&sent), vec![retry_frame(kind); attempts]);

        client.handle_frame(&wire_text(&refusal(kind))).expect("refusal past the bound");

        assert!(client.next_subscription_retry_at().is_none(), "past the bound nothing is scheduled");
        assert_eq!(
            client.retry_due_subscriptions(Instant::now() + Duration::from_secs(3600)).expect("nothing due"),
            0
        );
        assert!(take(&sent).is_empty());
        assert_eq!(codes.lock().expect("codes").len(), attempts + 1, "every refusal was reported");
    }
}

/// A refresh failure that carries the app's own limiter's code is a refresh-failure hint, not the shard's
/// frame-budget refusal: every one is reported and its retry is never ended by the bound.
pub fn an_app_level_rate_limit_is_not_counted_as_a_frame_refusal() {
    let attempts = limited_fixture()["maxAttempts"].as_u64().expect("maxAttempts") as usize + 2;

    for kind in [Kind::Query, Kind::Shape { resume: false }] {
        let (mut client, sent, codes) = open_limited(kind);
        let frame = match kind {
            Kind::Query => limited_fixture()["queryAppRefusalFrame"].clone(),
            Kind::Shape { .. } => limited_fixture()["shapeAppRefusalFrame"].clone(),
        };

        for _ in 0..attempts {
            client.handle_frame(&wire_text(&frame)).expect("app-level refusal");
            let d = client
                .next_subscription_retry_at()
                .expect("the app's own limiter's hint is never ended by the bound");

            assert_eq!(client.retry_due_subscriptions(d).expect("due"), 1);
        }

        assert_eq!(take(&sent), vec![retry_frame(kind); attempts]);
        assert_eq!(*codes.lock().expect("codes"), vec![Some("TOO_MANY_REQUESTS".to_string()); attempts]);
    }
}

/// The app's own limiter refusing a subscription's seed arrives with no hint: it is reported once and
/// nothing is scheduled.
pub fn an_app_level_rate_limit_without_a_hint_is_reported_once() {
    for kind in [Kind::Query, Kind::Shape { resume: false }] {
        let (mut client, sent, codes) = open_limited(kind);
        let frame = match kind {
            Kind::Query => limited_fixture()["queryAppSeedRefusalFrame"].clone(),
            Kind::Shape { .. } => limited_fixture()["shapeAppSeedRefusalFrame"].clone(),
        };

        client.handle_frame(&wire_text(&frame)).expect("app-level seed refusal");

        assert!(client.next_subscription_retry_at().is_none(), "a hint-less refusal schedules nothing");
        assert_eq!(
            client.retry_due_subscriptions(Instant::now() + Duration::from_secs(3600)).expect("nothing due"),
            0
        );
        assert!(take(&sent).is_empty());
        assert_eq!(*codes.lock().expect("codes"), vec![Some("TOO_MANY_REQUESTS".to_string())]);
    }
}

pub fn a_refresh_failure_hint_is_never_bounded() {
    let attempts = limited_fixture()["maxAttempts"].as_u64().expect("maxAttempts");
    let (mut client, _sent, _codes) = open_limited(Kind::Query);

    for _ in 0..attempts + 2 {
        client.handle_frame(&wire_text(&retry_fixture()["hintFrame"])).expect("hint");

        assert!(client.next_subscription_retry_at().is_some(), "only a rate-limit refusal is counted");
    }
}

pub fn an_answer_restarts_the_refusal_count() {
    let golden = limited_fixture();
    let attempts = golden["maxAttempts"].as_u64().expect("maxAttempts") as usize;

    for reset in golden["resetFrames"].as_array().expect("resetFrames") {
        let kind = if reset["kind"] == "shape" {
            Kind::Shape { resume: false }
        } else {
            Kind::Query
        };
        let (mut client, sent, _codes) = open_limited(kind);

        if reset["kind"] == "query" {
            // `delta`, `resume` and `settled` only apply to a subscription that holds a base.
            client.handle_frame(&wire_text(&golden["querySeedFrame"])).expect("seed");
        }

        for _ in 0..attempts {
            client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
            let d = client.next_subscription_retry_at().expect("pending");

            client.retry_due_subscriptions(d).expect("due");
        }

        client.handle_frame(&wire_text(&reset["frame"])).expect("answer");
        take(&sent);

        for _ in 0..attempts {
            client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
            let d = client
                .next_subscription_retry_at()
                .unwrap_or_else(|| panic!("the count starts over after {}", reset["name"]));

            client.retry_due_subscriptions(d).expect("due");
        }

        assert_eq!(take(&sent).len(), attempts);
    }
}

pub fn a_socket_change_restarts_the_refusal_count() {
    let golden = limited_fixture();
    let attempts = golden["maxAttempts"].as_u64().expect("maxAttempts") as usize;

    for kind in [Kind::Query, Kind::Shape { resume: false }] {
        for detach_first in [true, false] {
            let (mut client, sent, _codes) = open_limited(kind);

            for _ in 0..attempts {
                client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
                let d = client.next_subscription_retry_at().expect("pending");

                client.retry_due_subscriptions(d).expect("due");
            }

            client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");
            assert!(client.next_subscription_retry_at().is_none(), "the bound is spent");

            if detach_first {
                client.detach_socket(None, None);
            }

            client.attach_socket(recording_sender(&sent), None);
            client.handle_frame(&wire_text(&refusal(kind))).expect("refusal");

            assert!(client.next_subscription_retry_at().is_some(), "a new socket owes its retries afresh");
        }
    }
}

pub fn detaching_cancels_a_pending_shape_retry() {
    let (mut client, _sent, _codes) = open_limited(Kind::Shape { resume: false });
    client.handle_frame(&wire_text(&refusal(Kind::Shape { resume: false }))).expect("refusal");

    client.detach_socket(None, None);

    assert!(client.next_subscription_retry_at().is_none());
}

/// The manifest case: every check above.
pub fn subscribe_refused_for_rate_is_retried_at_the_hint() {
    a_refused_subscribe_is_re_sent_once_at_the_hint();
    the_retries_are_bounded_and_the_last_refusal_stays_reported();
    an_app_level_rate_limit_is_not_counted_as_a_frame_refusal();
    an_app_level_rate_limit_without_a_hint_is_reported_once();
    a_refresh_failure_hint_is_never_bounded();
    an_answer_restarts_the_refusal_count();
    a_socket_change_restarts_the_refusal_count();
    detaching_cancels_a_pending_shape_retry();
}

/// The `subscriptionRetry` golden cases, as the manifest names them.
pub fn subscription_retry_hint_resubscribes_once() {
    re_subscribes_once_cold_at_the_hint();
    the_error_still_reaches_the_handler();
    a_later_hint_replaces_the_pending_one();
    each_cancel_frame_cancels();
    no_retry_frames_schedule_nothing();
    unsubscribe_cancels();
    detach_cancels();
    attach_cancels();
    a_hint_after_detach_or_close_schedules_nothing();
    close_cancels();
    the_hint_is_clamped();
    a_data_frame_that_cannot_be_applied_keeps_the_retry();
    a_settled_that_cuts_off_a_run_keeps_the_retry();
    a_cold_retry_forgets_the_confirmed_cursor();
    a_slow_error_handler_does_not_push_the_retry_later();
}
