//! A reconnect rejoins whisper topics in registration order, as the reference does, and a whisper
//! frame with no `data` key (JSON drops an `undefined`) reaches its listeners as null.

use std::sync::{Arc, Mutex};

use lunora::{Client, WireValue};
use serde_json::Value;

fn rejoined(client: &mut Client, sent: &Arc<Mutex<Vec<Value>>>) -> Vec<String> {
    sent.lock().expect("sent").clear();
    client.detach_socket(Some(1006), Some(""));

    let handle = Arc::clone(sent);

    client.attach_socket(Box::new(move |frame| handle.lock().expect("sent").push(frame.clone())), None);

    let sent = sent.lock().expect("sent");

    sent.iter()
        .filter(|frame| frame["type"] == "whisper_subscribe")
        .map(|frame| frame["topic"].as_str().expect("topic").to_string())
        .collect()
}

#[test]
fn topics_rejoin_in_registration_order() {
    let mut client = Client::new("https://app.example", None);
    let sent: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&sent);

    client.attach_socket(Box::new(move |frame| handle.lock().expect("sent").push(frame.clone())), None);

    let leave_z = client.whisper_subscribe("z", Box::new(|_| {}), None);

    client.whisper_subscribe("room:a", Box::new(|_| {}), None);
    client.whisper_subscribe("m", Box::new(|_| {}), None);

    assert_eq!(rejoined(&mut client, &sent), ["z", "room:a", "m"]);

    // A topic left and joined again is a new registration: it goes to the end.
    client.whisper_unsubscribe(leave_z);
    client.whisper_subscribe("z", Box::new(|_| {}), None);

    assert_eq!(rejoined(&mut client, &sent), ["room:a", "m", "z"]);
}

#[test]
fn a_whisper_with_no_data_key_is_delivered_as_null() {
    let mut client = Client::new("https://app.example", None);
    let delivered: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&delivered);

    client.attach_socket(Box::new(|_frame| {}), None);
    client.whisper_subscribe(
        "room:general",
        Box::new(move |value| handle.lock().expect("delivered").push(value.clone())),
        None,
    );
    client.handle_frame(r#"{"type":"whisper","topic":"room:general"}"#).expect("frame");

    assert_eq!(*delivered.lock().expect("delivered"), [WireValue::Null]);
}
