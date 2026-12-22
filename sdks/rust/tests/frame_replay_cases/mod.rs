//! Replays `protocol/fixtures/frame-replay.json` through this port and compares what it observably
//! did with what the reference client did. The file's `$comment` defines the step vocabulary.
//!
//! A plain function, dispatched from `conformance.rs` and wrapped in a `#[test]` there.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use lunora::client::{Client, SubscriptionError};
use lunora::wire::{encode_wire, from_json, WireValue};
use serde_json::{json, Map, Value};

use crate::fixture;

type Log = Arc<Mutex<Vec<Value>>>;

/// The three frames a `generatedPoke` step stands for.
fn expand_generated_poke(poke: &Value) -> Vec<Value> {
    let mut rows_patch = Vec::new();

    for ops in poke["ops"].as_array().expect("ops") {
        let (from, to) = (ops["from"].as_i64().expect("from"), ops["to"].as_i64().expect("to"));
        let step = ops["step"].as_i64().unwrap_or(1);
        let mut index = from;

        while index <= to {
            let key = format!("m{index}");

            if ops["op"] == json!("delete") {
                rows_patch.push(json!({ "key": key, "op": "delete", "table": "messages" }));
            } else {
                let mut value = json!({ "_id": key, "n": index });

                if let Some(text) = ops.get("text") {
                    value["text"] = text.clone();
                }

                rows_patch.push(json!({ "key": key, "op": ops["op"], "table": "messages", "value": value }));
            }

            index += step;
        }
    }

    let mut start = json!({ "type": "pokeStart", "pokeId": poke["pokeId"] });
    let mut part = json!({ "type": "pokePart", "pokeId": poke["pokeId"], "shapeId": poke["shapeId"], "rowsPatch": rows_patch });
    let mut end = json!({ "type": "pokeEnd", "pokeId": poke["pokeId"] });

    if let Some(epoch) = poke.get("epoch") {
        start["epoch"] = epoch.clone();
        end["epoch"] = epoch.clone();
    }

    if poke["reset"] == json!(true) {
        part["reset"] = json!(true);
    }

    if let Some(checkpoint) = poke.get("checkpoint") {
        end["checkpoint"] = checkpoint.clone();
    }

    vec![start, part, end]
}

/// Drives one case through a fresh client and returns `{events, sent}`.
fn replay(replay_file: &Value, case: &Value) -> Value {
    let subscription_types: Vec<Value> = replay_file["subscriptionFrameTypes"].as_array().expect("types").clone();
    let sent: Log = Arc::new(Mutex::new(Vec::new()));
    let events: Log = Arc::new(Mutex::new(Vec::new()));
    let by_id = case["compareRowsBy"] == json!("_id");

    let sender = |sent: &Log, types: Vec<Value>| {
        let outbound = Arc::clone(sent);

        Box::new(move |frame: &Value| {
            if types.contains(&frame["type"]) {
                outbound.lock().expect("sent").push(frame.clone());
            }
        }) as lunora::client::FrameSender
    };

    let mut client = Client::new("https://app.example", None);
    client.client_id = "client-test".to_string();
    client.attach_socket(sender(&sent, subscription_types.clone()), None);

    let last_sent_id = |kind: &str| -> String {
        let frames = sent.lock().expect("sent");

        frames
            .iter()
            .rev()
            .find(|frame| frame["type"] == json!(kind))
            .map(|frame| frame["id"].as_str().expect("id").to_string())
            .expect("a sent frame")
    };

    let error_handler = |holder: &Arc<Mutex<String>>| {
        let (holder, events) = (Arc::clone(holder), Arc::clone(&events));

        Some(Box::new(move |error: &SubscriptionError| {
            let id = holder.lock().expect("id").clone();

            events.lock().expect("events").push(json!({ "id": id, "error": error.code }));
        }) as Box<dyn Fn(&SubscriptionError) + Send>)
    };

    for step in case["steps"].as_array().expect("steps") {
        if let Some(spec) = step.get("subscribe") {
            let holder = Arc::new(Mutex::new(String::new()));
            let (value_holder, value_events) = (Arc::clone(&holder), Arc::clone(&events));

            client.subscribe(
                spec["functionPath"].as_str().expect("functionPath"),
                from_json(&spec["args"]),
                Some(Box::new(move |value| {
                    let id = value_holder.lock().expect("id").clone();

                    value_events
                        .lock()
                        .expect("events")
                        .push(json!({ "id": id, "value": encode_wire(value).expect("encode") }));
                })),
                error_handler(&holder),
            );
            *holder.lock().expect("id") = last_sent_id("subscribe");
        } else if let Some(spec) = step.get("subscribeShape") {
            let holder = Arc::new(Mutex::new(String::new()));
            let (rows_holder, rows_events) = (Arc::clone(&holder), Arc::clone(&events));

            client.subscribe_shape(
                spec["name"].as_str().expect("name"),
                Some(from_json(&spec["args"])),
                Some(Box::new(move |rows| {
                    let id = rows_holder.lock().expect("id").clone();

                    let published = if by_id {
                        let ids = rows.iter().map(|row| encode_wire(row).expect("encode")["_id"].clone()).collect();

                        Value::Array(ids)
                    } else {
                        encode_wire(&WireValue::Array(rows.iter().map(|row| (*row).clone()).collect())).expect("encode")
                    };

                    rows_events.lock().expect("events").push(json!({ "id": id, "rows": published }));
                })),
                error_handler(&holder),
            );
            *holder.lock().expect("id") = last_sent_id("shape_subscribe");
        } else if let Some(id) = step.get("unsubscribe").or_else(|| step.get("unsubscribeShape")) {
            client.unsubscribe(id.as_str().expect("id"));
        } else if let Some(frame) = step.get("frame") {
            client.handle_frame(&frame.to_string()).expect("a frame must never fail handle_frame");
        } else if let Some(poke) = step.get("generatedPoke") {
            for frame in expand_generated_poke(poke) {
                client.handle_frame(&frame.to_string()).expect("a frame must never fail handle_frame");
            }
        } else if let Some(elapse) = step.get("elapse") {
            let milliseconds = elapse.as_u64().expect("elapse");

            client
                .retry_due_subscriptions(Instant::now() + Duration::from_millis(milliseconds))
                .expect("retry");
        } else if step.get("reconnect") == Some(&json!(true)) {
            client.detach_socket(None, None);
            client.attach_socket(sender(&sent, subscription_types.clone()), None);
            client.resend_subscriptions().expect("resend");
        } else {
            panic!("unknown step {step}");
        }
    }

    client.close();

    let mut observed = Map::new();

    observed.insert("events".into(), Value::Array(events.lock().expect("events").clone()));
    observed.insert("sent".into(), Value::Array(sent.lock().expect("sent").clone()));

    Value::Object(observed)
}

pub fn frame_replay_matches_reference() {
    let replay_file = fixture("frame-replay.json");
    let cases = replay_file["cases"].as_array().expect("cases");

    assert!(!cases.is_empty(), "frame-replay.json must carry cases");

    // Every case runs so one report names all the drifts, not only the first.
    let failing: Vec<String> = cases
        .iter()
        // `Value` equality ignores key order and reads 1 and 1.0 alike, which is what the reference's deep-equal does.
        .filter(|case| replay(&replay_file, case) != case["expect"])
        .map(|case| case["name"].to_string())
        .collect();

    assert!(failing.is_empty(), "replay differs from the reference in: {}", failing.join(", "));
}
