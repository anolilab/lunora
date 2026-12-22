//! A shape view keeps insertion order across deletes: survivors stay put, and a key deleted then
//! set again in one poke moves to the end.

use std::sync::{Arc, Mutex};

use lunora::{Client, WireValue};
use serde_json::{json, Value};

fn ids(rows: &[&WireValue]) -> Vec<String> {
    rows.iter()
        .map(|row| match row {
            WireValue::Object(fields) => match fields.iter().find(|(name, _)| name == "_id") {
                Some((_, WireValue::String(id))) => id.clone(),
                other => panic!("row without a string _id: {other:?}"),
            },
            other => panic!("row is not an object: {other:?}"),
        })
        .collect()
}

#[test]
fn shape_view_order_across_deletes_in_one_poke() {
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let last: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let handle = Arc::clone(&last);

    client.subscribe_shape("s", None, Some(Box::new(move |rows| *handle.lock().expect("last") = ids(rows))), None);

    let mut poke = |id: &str, checkpoint: u64, operations: Vec<Value>| {
        for frame in [
            json!({"type": "pokeStart", "pokeId": id}),
            json!({"type": "pokePart", "pokeId": id, "shapeId": "shape_1", "rowsPatch": operations}),
            json!({"type": "pokeEnd", "pokeId": id, "checkpoint": checkpoint}),
        ] {
            client.handle_frame(&frame.to_string()).expect("frame");
        }
    };
    let upsert = |key: &str| json!({"op": "upsert", "key": key, "value": {"_id": key}});
    let remove = |key: &str| json!({"op": "delete", "key": key});

    poke("p1", 1, vec![upsert("a"), upsert("b"), upsert("c"), upsert("d")]);
    assert_eq!(*last.lock().expect("last"), ["a", "b", "c", "d"]);

    poke("p2", 2, vec![remove("b"), remove("zzz"), remove("d")]);
    assert_eq!(*last.lock().expect("last"), ["a", "c"]);

    poke("p3", 3, vec![remove("a"), upsert("c"), upsert("a"), upsert("e")]);
    assert_eq!(*last.lock().expect("last"), ["c", "a", "e"]);

    // The same key deleted and set more than once in one poke ends where its last op leaves it.
    poke(
        "p4",
        4,
        vec![remove("c"), upsert("c"), remove("c"), upsert("c"), remove("e"), upsert("e"), remove("e")],
    );
    assert_eq!(*last.lock().expect("last"), ["a", "c"]);
}
