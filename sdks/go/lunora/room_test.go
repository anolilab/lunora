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
