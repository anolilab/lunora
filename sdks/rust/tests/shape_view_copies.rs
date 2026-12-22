//! A poke hands `on_rows` the view without copying it: a one-row poke on a large view allocates a
//! handful of times, not once per row held.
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

#[test]
fn one_row_poke_does_not_copy_the_view() {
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

    let mut poke = |id: &str, checkpoint: u64, operations: Vec<Value>| -> usize {
        client.handle_frame(&json!({"type": "pokeStart", "pokeId": id}).to_string()).expect("pokeStart");
        client
            .handle_frame(&json!({"type": "pokePart", "pokeId": id, "shapeId": "shape_1", "rowsPatch": operations}).to_string())
            .expect("pokePart");

        let end = json!({"type": "pokeEnd", "pokeId": id, "checkpoint": checkpoint}).to_string();
        let before = allocations();

        client.handle_frame(&end).expect("pokeEnd");

        allocations() - before
    };
    // Every row owns heap data (a field list and its strings), so a deep copy of the view costs
    // several allocations per row.
    let row = |key: &str| json!({"op": "upsert", "key": key, "value": {"_id": key, "text": "hello"}});

    poke("p1", 1, (0..ROWS).map(|index| row(&format!("k{index}"))).collect());
    assert_eq!(*delivered.lock().expect("delivered"), ROWS);

    let cost = poke("p2", 2, vec![row("k7")]);

    assert_eq!(*delivered.lock().expect("delivered"), ROWS);
    assert!(
        cost < ROWS / 20,
        "a one-row poke on a {ROWS}-row view allocated {cost} times; the view was copied"
    );
}
