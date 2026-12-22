//! An identity switch blanks what a query's subscriber displays: the previous identity's rows must
//! not stay on screen until the new identity's snapshot arrives.

use std::sync::{Arc, Mutex};

use lunora::{Client, WireValue};

#[test]
fn switch_publishes_a_blank_value_but_first_sign_in_and_same_identity_do_not() {
    let mut client = Client::new("https://app.example", None);
    let seen: Arc<Mutex<Vec<WireValue>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&seen);

    client.attach_socket(Box::new(|_frame| {}), None);
    client.subscribe(
        "f:q",
        WireValue::Object(vec![]),
        Some(Box::new(move |value| handle.lock().expect("seen").push(value.clone()))),
        None,
    );
    client
        .handle_frame(r#"{"cursor":3,"data":{"n":1},"epoch":"e","id":"sub_1","type":"data"}"#)
        .expect("data frame");

    client.set_identity(Some("u1".into())).expect("first sign-in");
    client.set_identity(Some("u1".into())).expect("same identity");
    assert_eq!(seen.lock().expect("seen").len(), 1);

    client.set_identity(Some("u2".into())).expect("switch");

    let seen = seen.lock().expect("seen");

    assert_eq!(seen.len(), 2);
    assert_eq!(seen[1], WireValue::Null);
}
