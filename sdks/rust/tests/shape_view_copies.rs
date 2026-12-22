//! A poke does not copy the rows it carries or the view it lands on: a one-row poke on a large view
//! allocates a handful of times, not once per row held, and buffering a part costs about what
//! parsing it does.
//!
//! Its own test binary because it installs a counting global allocator; the count is kept per
//! thread, so the harness's other threads do not leak into it.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::{Arc, Mutex};

use lunora::{Client, WireValue};
use serde_json::{json, Value};

struct CountingAllocator;

thread_local! {
    static ALLOCATIONS: Cell<usize> = const { Cell::new(0) };
}

// SAFETY: every call forwards to `System` unchanged; the counter is a const-initialised
// thread-local `Cell`, which never allocates, so counting cannot recurse into the allocator.
unsafe impl GlobalAlloc for CountingAllocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let _ = ALLOCATIONS.try_with(|count| count.set(count.get() + 1));

        System.alloc(layout)
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout);
    }
}

#[global_allocator]
static GLOBAL: CountingAllocator = CountingAllocator;

fn allocations() -> usize {
    ALLOCATIONS.with(Cell::get)
}

const ROWS: usize = 4_000;

/// Every row owns heap data (a field list and its strings), so a deep copy costs several
/// allocations per row.
fn row(key: &str) -> Value {
    json!({"op": "upsert", "key": key, "value": {"_id": key, "text": "hello"}})
}

fn frame(client: &mut Client, value: &Value) -> usize {
    let raw = value.to_string();
    let before = allocations();

    client.handle_frame(&raw).expect("frame");

    allocations() - before
}

fn subscribed() -> (Client, Arc<Mutex<usize>>) {
    let mut client = Client::new("https://app.example", None);

    client.attach_socket(Box::new(|_frame| {}), None);

    let delivered = Arc::new(Mutex::new(0usize));
    let handle = Arc::clone(&delivered);

    client.subscribe_shape(
        "s",
        None,
        Some(Box::new(move |rows: &[&WireValue]| *handle.lock().expect("delivered") = rows.len())),
        None,
    );

    (client, delivered)
}

fn poke(client: &mut Client, id: &str, checkpoint: u64, operations: Vec<Value>) -> usize {
    frame(client, &json!({"type": "pokeStart", "pokeId": id}));
    frame(
        client,
        &json!({"type": "pokePart", "pokeId": id, "shapeId": "shape_1", "rowsPatch": operations}),
    );
    frame(client, &json!({"type": "pokeEnd", "pokeId": id, "checkpoint": checkpoint}))
}

#[test]
fn one_row_poke_does_not_copy_the_view() {
    let (mut client, delivered) = subscribed();

    poke(&mut client, "p1", 1, (0..ROWS).map(|index| row(&format!("k{index}"))).collect());
    assert_eq!(*delivered.lock().expect("delivered"), ROWS);

    let cost = poke(&mut client, "p2", 2, vec![row("k7")]);

    assert_eq!(*delivered.lock().expect("delivered"), ROWS);
    assert!(
        cost < ROWS / 20,
        "a one-row poke on a {ROWS}-row view allocated {cost} times; the view was copied"
    );
}

#[test]
fn poke_part_buffers_its_rows_without_copying_them() {
    let (mut client, delivered) = subscribed();
    let part = json!({
        "type": "pokePart",
        "pokeId": "p1",
        "shapeId": "shape_1",
        "rowsPatch": (0..ROWS).map(|index| row(&format!("k{index}"))).collect::<Vec<_>>(),
    })
    .to_string();
    let before = allocations();
    let parsed: Value = serde_json::from_str(&part).expect("parse");
    let parse = allocations() - before;

    drop(parsed);
    frame(&mut client, &json!({"type": "pokeStart", "pokeId": "p1"}));

    let before = allocations();

    client.handle_frame(&part).expect("pokePart");

    let cost = allocations() - before;

    assert!(
        cost < parse + parse / 4,
        "buffering a {ROWS}-row part allocated {cost} times against {parse} to parse it; the rows were copied"
    );

    frame(&mut client, &json!({"type": "pokeEnd", "pokeId": "p1", "checkpoint": 1}));
    assert_eq!(*delivered.lock().expect("delivered"), ROWS);
}
