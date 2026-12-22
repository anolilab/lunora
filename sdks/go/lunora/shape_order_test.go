package lunora

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestShapeViewOrderAcrossDeletesInOnePoke(t *testing.T) {
	client := NewClient("http://x", nil)
	client.AttachSocket(func(map[string]any) error { return nil }, nil)

	var last []any

	client.SubscribeShape("s", nil, func(rows []any) { last = rows }, nil)

	frame := func(value map[string]any) {
		raw, _ := json.Marshal(value)
		if _, err := client.HandleFrame(raw); err != nil {
			t.Fatal(err)
		}
	}
	upsert := func(key string) map[string]any {
		return map[string]any{"op": "upsert", "key": key, "value": map[string]any{"_id": key}}
	}
	remove := func(key string) map[string]any { return map[string]any{"op": "delete", "key": key} }
	poke := func(id string, checkpoint int, operations ...any) {
		frame(map[string]any{"type": "pokeStart", "pokeId": id})
		frame(map[string]any{"type": "pokePart", "pokeId": id, "shapeId": "shape_1", "rowsPatch": operations})
		frame(map[string]any{"type": "pokeEnd", "pokeId": id, "checkpoint": checkpoint})
	}
	ids := func() []string {
		out := make([]string, 0, len(last))
		for _, row := range last {
			out = append(out, row.(map[string]any)["_id"].(string))
		}

		return out
	}

	poke("p1", 1, upsert("a"), upsert("b"), upsert("c"), upsert("d"))

	if got := ids(); !reflect.DeepEqual(got, []string{"a", "b", "c", "d"}) {
		t.Fatalf("seed order = %v", got)
	}

	// Deleting several rows keeps the survivors in place; a delete of an absent key is a no-op.
	poke("p2", 2, remove("b"), remove("zzz"), remove("d"))

	if got := ids(); !reflect.DeepEqual(got, []string{"a", "c"}) {
		t.Fatalf("after deletes = %v", got)
	}

	// A key deleted and set again in one poke moves to the end, as a delete then an insert does
	// across two pokes; an update of a surviving key keeps its slot.
	poke("p3", 3, remove("a"), upsert("c"), upsert("a"), upsert("e"))

	if got := ids(); !reflect.DeepEqual(got, []string{"c", "a", "e"}) {
		t.Fatalf("after delete + re-insert = %v", got)
	}

	// The same key deleted and set more than once in one poke: it ends where its last op leaves it.
	poke("p4", 4, remove("c"), upsert("c"), remove("c"), upsert("c"), remove("e"), upsert("e"), remove("e"))

	if got := ids(); !reflect.DeepEqual(got, []string{"a", "c"}) {
		t.Fatalf("after repeated delete + re-insert = %v", got)
	}
}
