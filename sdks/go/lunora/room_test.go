package lunora

import "testing"

func TestAClosedRoomRefusesSends(t *testing.T) {
	var sent []map[string]any

	client := NewClient("http://x", nil)
	client.AttachSocket(func(frame map[string]any) error {
		sent = append(sent, frame)

		return nil
	}, nil)

	room := client.ConnectRoom("general", func(any) {}, nil)

	// Another listener keeps the topic joined, so only the room's own close can refuse the send.
	client.WhisperSubscribe("room:general", func(any) {}, nil)

	if !room.Send(1) {
		t.Fatal("an open room must send")
	}

	room.Close()
	room.Close()

	sent = nil

	if room.Send(2) {
		t.Fatal("a closed room must report its send as not sent")
	}

	for _, frame := range sent {
		if frame["type"] == "whisper" {
			t.Fatalf("a closed room wrote a whisper frame: %v", frame)
		}
	}
}

func TestAnIdentitySwitchDropsThePreviousIdentitysPendingLayers(t *testing.T) {
	client := NewClient("http://x", nil)
	client.SetOfflineQueue(NewOfflineQueue(OfflineQueueOptions{QueueBeforeFirstConnect: true}))

	var seen []any

	identity := "u1"
	_ = client.SetIdentity(&identity)
	client.AttachSocket(func(map[string]any) error { return nil }, nil)
	client.Subscribe("f:q", map[string]any{}, func(value any) { seen = append(seen, value) }, nil, "")

	if _, err := client.HandleFrame([]byte(`{"cursor":3,"data":[{"_id":"x"}],"epoch":"e","id":"sub_1","type":"data"}`)); err != nil {
		t.Fatal(err)
	}

	client.DetachSocket(1006, "")

	// A transform that ignores the current value and carries rows read under the first identity.
	outcome, err := client.Submit(SubmitOptions{FunctionPath: "f:q", Args: map[string]any{}, Optimistic: func(any) any {
		return []any{map[string]any{"_id": "x"}, map[string]any{"_id": "opt"}}
	}})
	if err != nil || outcome.Status != "queued" {
		t.Fatalf("the write must queue: %v %v", outcome.Status, err)
	}

	switched := "u2"
	_ = client.SetIdentity(&switched)

	if last := seen[len(seen)-1]; last != nil {
		t.Fatalf("a switch must blank the displayed value, got %v", last)
	}
}
