package lunora

// Replays protocol/fixtures/frame-replay.json through this port and compares what it
// observably did with what the reference client did. The file's $comment defines the
// step vocabulary.

import (
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
)

// expandGeneratedPoke is the three frames a generatedPoke step stands for.
func expandGeneratedPoke(poke map[string]any) []map[string]any {
	rowsPatch := []any{}
	ops, _ := poke["ops"].([]any)

	for _, raw := range ops {
		spec, _ := raw.(map[string]any)
		from, to := int(spec["from"].(float64)), int(spec["to"].(float64))

		step := 1
		if value, ok := spec["step"].(float64); ok {
			step = int(value)
		}

		for index := from; index <= to; index += step {
			key := fmt.Sprintf("m%d", index)

			if spec["op"] == "delete" {
				rowsPatch = append(rowsPatch, map[string]any{"key": key, "op": "delete", "table": "messages"})

				continue
			}

			value := map[string]any{"_id": key, "n": index}
			if text, ok := spec["text"]; ok {
				value["text"] = text
			}

			rowsPatch = append(rowsPatch, map[string]any{"key": key, "op": spec["op"], "table": "messages", "value": value})
		}
	}

	start := map[string]any{"type": "pokeStart", "pokeId": poke["pokeId"]}
	part := map[string]any{"type": "pokePart", "pokeId": poke["pokeId"], "shapeId": poke["shapeId"], "rowsPatch": rowsPatch}
	end := map[string]any{"type": "pokeEnd", "pokeId": poke["pokeId"]}

	if epoch, ok := poke["epoch"]; ok {
		start["epoch"], end["epoch"] = epoch, epoch
	}

	if poke["reset"] == true {
		part["reset"] = true
	}

	if checkpoint, ok := poke["checkpoint"]; ok {
		end["checkpoint"] = checkpoint
	}

	return []map[string]any{start, part, end}
}

// replayCase drives one case through a fresh client and returns {events, sent}.
func replayCase(t *testing.T, replay map[string]any, testCase map[string]any) map[string]any {
	t.Helper()

	subscriptionTypes := []string{}
	for _, name := range replay["subscriptionFrameTypes"].([]any) {
		subscriptionTypes = append(subscriptionTypes, name.(string))
	}

	var sent []map[string]any

	record := func(frame map[string]any) error {
		if kind, _ := frame["type"].(string); slices.Contains(subscriptionTypes, kind) {
			sent = append(sent, frame)
		}

		return nil
	}

	events := []any{}
	handles := map[string]Unsubscribe{}
	client := NewClient("https://app.example", nil)
	client.SetClientID("client-test")
	client.AttachSocket(record, nil)

	lastSentID := func(kind string) string {
		for index := len(sent) - 1; index >= 0; index-- {
			if sent[index]["type"] == kind {
				return sent[index]["id"].(string)
			}
		}

		t.Fatalf("no %s frame was sent", kind)

		return ""
	}

	encode := func(value any) any {
		encoded, err := EncodeWire(value)
		if err != nil {
			t.Fatalf("encode %v: %v", value, err)
		}

		return encoded
	}

	byID := testCase["compareRowsBy"] == "_id"
	steps, _ := testCase["steps"].([]any)

	for _, raw := range steps {
		step, _ := raw.(map[string]any)

		switch {
		case step["subscribe"] != nil:
			spec := step["subscribe"].(map[string]any)
			holder := new(string)
			handle := client.Subscribe(spec["functionPath"].(string), spec["args"],
				func(value any) { events = append(events, map[string]any{"id": *holder, "value": encode(value)}) },
				func(err SubscriptionError) { events = append(events, map[string]any{"id": *holder, "error": err.Code}) },
				"")
			*holder = lastSentID("subscribe")
			handles[*holder] = handle
		case step["subscribeShape"] != nil:
			spec := step["subscribeShape"].(map[string]any)
			holder := new(string)
			handle := client.SubscribeShape(spec["name"].(string), spec["args"],
				func(rows []any) {
					if rows == nil {
						rows = []any{}
					}

					if byID {
						ids := []any{}
						for _, row := range rows {
							ids = append(ids, row.(map[string]any)["_id"])
						}

						events = append(events, map[string]any{"id": *holder, "rows": ids})

						return
					}

					events = append(events, map[string]any{"id": *holder, "rows": encode(rows)})
				},
				func(err SubscriptionError) { events = append(events, map[string]any{"id": *holder, "error": err.Code}) })
			*holder = lastSentID("shape_subscribe")
			handles[*holder] = handle
		case step["unsubscribe"] != nil:
			handles[step["unsubscribe"].(string)]()
		case step["unsubscribeShape"] != nil:
			handles[step["unsubscribeShape"].(string)]()
		case step["frame"] != nil:
			feedFrame(t, client, step["frame"])
		case step["generatedPoke"] != nil:
			for _, frame := range expandGeneratedPoke(step["generatedPoke"].(map[string]any)) {
				feedFrame(t, client, frame)
			}
		case step["elapse"] != nil:
			elapse := time.Duration(step["elapse"].(float64)) * time.Millisecond
			if _, err := client.RetryDueSubscriptions(time.Now().Add(elapse)); err != nil {
				t.Fatal(err)
			}
		case step["reconnect"] == true:
			client.DetachSocket(0, "")
			client.AttachSocket(record, nil)

			if err := client.ResendSubscriptions(); err != nil {
				t.Fatal(err)
			}
		default:
			t.Fatalf("unknown step %v", step)
		}
	}

	client.Close()

	sentFrames := []any{}
	for _, frame := range sent {
		sentFrames = append(sentFrames, frame)
	}

	return map[string]any{"events": events, "sent": sentFrames}
}

func TestFrameReplayMatchesReference(t *testing.T) {
	covers("frame_replay_matches_reference")

	replay := loadFixture(t, "frame-replay.json")

	cases, _ := replay["cases"].([]any)
	if len(cases) == 0 {
		t.Fatal("frame-replay.json must carry cases")
	}

	for _, raw := range cases {
		testCase, _ := raw.(map[string]any)
		name, _ := testCase["name"].(string)

		t.Run(name, func(t *testing.T) {
			got := normalise(t, replayCase(t, replay, testCase))

			var want any

			encoded, err := json.Marshal(testCase["expect"])
			if err != nil {
				t.Fatal(err)
			}

			if err := json.Unmarshal(encoded, &want); err != nil {
				t.Fatal(err)
			}

			if !reflect.DeepEqual(got, want) {
				t.Errorf("replay differs from the reference\n got: %s\nwant: %s", wireText(t, got), wireText(t, want))
			}
		})
	}
}
