package lunora

import (
	"reflect"
	"testing"
)

func TestWhisperTopicsRejoinInRegistrationOrder(t *testing.T) {
	var sent []map[string]any

	client := NewClient("http://x", nil)
	send := func(frame map[string]any) error {
		sent = append(sent, frame)

		return nil
	}
	rejoined := func() []string {
		sent = nil
		client.DetachSocket(1006, "")
		client.AttachSocket(send, nil)

		var topics []string

		for _, frame := range sent {
			if frame["type"] == "whisper_subscribe" {
				topics = append(topics, frame["topic"].(string))
			}
		}

		return topics
	}

	client.AttachSocket(send, nil)

	noop := func(any) {}
	leaveZ := client.WhisperSubscribe("z", noop, nil)
	client.WhisperSubscribe("room:a", noop, nil)
	client.WhisperSubscribe("m", noop, nil)

	if got := rejoined(); !reflect.DeepEqual(got, []string{"z", "room:a", "m"}) {
		t.Fatalf("rejoin order = %v, want registration order", got)
	}

	// A topic left and joined again is a new registration: it goes to the end.
	leaveZ()
	client.WhisperSubscribe("z", noop, nil)

	if got := rejoined(); !reflect.DeepEqual(got, []string{"room:a", "m", "z"}) {
		t.Fatalf("rejoin order after leave and re-join = %v", got)
	}
}
