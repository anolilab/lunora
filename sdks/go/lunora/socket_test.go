package lunora

// The WebSocket session: the connect frame every socket opens with, the close codes
// that say why a socket ended, and whisper topics. Each case drives the port's own
// calls and records its manifest name through covers, as the other suites do.

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"reflect"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

// withPageDeltaCaps is a connect golden plus the capability the port announces on
// every open. Only the plain, context and token goldens exist in the fixture and the
// port always adds pageDelta, so the expectation is derived rather than duplicated.
func withPageDeltaCaps(golden any) map[string]any {
	object, _ := golden.(map[string]any)
	out := map[string]any{"caps": []any{"pageDelta"}}

	for key, value := range object {
		out[key] = value
	}

	return out
}

// fakeSocket records every frame the client writes to it, connect included.
type fakeSocket struct {
	frames []map[string]any
}

func (s *fakeSocket) send(frame map[string]any) error {
	s.frames = append(s.frames, frame)

	return nil
}

// recordSubscriptionFrames records what a socket is sent, leaving out connect. The
// tests that count subscription frames use it: AttachSocket sends connect first on
// every open, and connect is not a subscription frame.
func recordSubscriptionFrames(sent *[]map[string]any) FrameSender {
	return func(frame map[string]any) error {
		if frame["type"] != "connect" {
			*sent = append(*sent, frame)
		}

		return nil
	}
}

// TestConnectFrameFirstAndCarriesSessionToken pins the order on every open: connect
// first, then the subscriptions. The session credential rides connect, the RPC bearer
// never does, and neither reaches a URL.
func TestConnectFrameFirstAndCarriesSessionToken(t *testing.T) {
	covers("connect_frame_first_and_carries_session_token")

	goldens, _ := loadFixture(t, "ws-frames.json")["clientFrames"].(map[string]any)
	const session = "session-token"
	const bearer = "rpc-bearer"

	client := NewClient("https://app.example", nil)
	client.SetClientID("client-test")
	mustSet(t, client.SetIdentity(stringPtr("user-a")))
	mustSet(t, client.SetAuthToken(bearer))

	// Registered before any socket is attached, so it goes out on the resend.
	client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, nil, "")

	bare := &fakeSocket{}
	client.AttachSocket(bare.send, nil)

	if len(bare.frames) == 0 || bare.frames[0]["type"] != "connect" {
		t.Fatalf("first frame of an open = %v, want connect", bare.frames)
	}

	if got, want := canonical(t, bare.frames[0]), canonical(t, goldens["connect-with-page-delta-caps"]); got != want {
		t.Errorf("connect without a session credential:\n got: %s\nwant: %s", got, want)
	}

	client.SetSessionToken(session)

	open := &fakeSocket{}
	client.AttachSocket(open.send, nil)
	client.ResendSubscriptions()

	if len(open.frames) != 2 || open.frames[0]["type"] != "connect" || open.frames[1]["type"] != "subscribe" {
		t.Fatalf("frames after attach and resend = %v, want [connect, subscribe]", open.frames)
	}

	if got, want := canonical(t, open.frames[0]), canonical(t, withPageDeltaCaps(goldens["connect-with-token"])); got != want {
		t.Errorf("connect with a session credential:\n got: %s\nwant: %s", got, want)
	}

	for _, frame := range append(bare.frames, open.frames...) {
		if strings.Contains(canonical(t, frame), bearer) {
			t.Errorf("a frame carries the RPC bearer: %s", canonical(t, frame))
		}
	}

	for _, raw := range []string{client.WSURL("", ""), client.WSURL("tenant_a", "ticket-abc")} {
		if strings.Contains(raw, session) || strings.Contains(raw, bearer) {
			t.Errorf("socket URL %q carries a credential", raw)
		}
	}

	// The builder itself, not only what attach emits, matches both token goldens.
	if got, want := canonical(t, BuildConnectFrame("client-test", nil, session)), canonical(t, goldens["connect-with-token"]); got != want {
		t.Errorf("BuildConnectFrame with token:\n got: %s\nwant: %s", got, want)
	}

	if got, want := canonical(t, BuildConnectFrame("client-test", map[string]any{"roomId": "general"}, session)), canonical(t, goldens["connect-with-token-and-context"]); got != want {
		t.Errorf("BuildConnectFrame with token and context:\n got: %s\nwant: %s", got, want)
	}
}

// TestWSURLCarriesOnlyTheAdminTicket pins the one credential allowed in ?token=: the
// admin ticket, and nothing else, even with both other credentials set.
func TestWSURLCarriesOnlyTheAdminTicket(t *testing.T) {
	covers("ws_url_carries_only_the_admin_ticket")

	client := NewClient("https://app.example", nil)
	mustSet(t, client.SetIdentity(stringPtr("user-a")))
	mustSet(t, client.SetAuthToken("rpc-bearer"))
	client.SetSessionToken("session-token")

	parsed, err := url.Parse(client.WSURL("tenant_a", "ticket-abc"))
	if err != nil {
		t.Fatalf("parse socket URL: %v", err)
	}

	if got := parsed.Query()["token"]; len(got) != 1 || got[0] != "ticket-abc" {
		t.Errorf("token parameters = %v, want exactly [ticket-abc]", got)
	}

	bare, err := url.Parse(client.WSURL("", ""))
	if err != nil {
		t.Fatalf("parse bare socket URL: %v", err)
	}

	if _, present := bare.Query()["token"]; present {
		t.Errorf("socket URL without a ticket = %q, want no token parameter", bare.String())
	}

	for _, raw := range []string{parsed.String(), bare.String()} {
		if strings.Contains(raw, "session-token") || strings.Contains(raw, "rpc-bearer") {
			t.Errorf("socket URL %q carries a credential that is not the ticket", raw)
		}
	}
}

// TestAttachSocketCarriesConnectionContext pins that context reaches connect only when
// the caller gives it, and that each combination matches its golden.
func TestAttachSocketCarriesConnectionContext(t *testing.T) {
	covers("attach_socket_carries_connection_context")

	goldens, _ := loadFixture(t, "ws-frames.json")["clientFrames"].(map[string]any)
	context := map[string]any{"roomId": "general"}

	client := NewClient("https://app.example", nil)
	client.SetClientID("client-test")

	steps := []struct {
		name    string
		token   string
		context map[string]any
		golden  string
	}{
		{name: "neither", golden: "connect"},
		{name: "context only", context: context, golden: "connect-with-context"},
		{name: "token and context", token: "session-token", context: context, golden: "connect-with-token-and-context"},
		{name: "token only", token: "session-token", golden: "connect-with-token"},
	}

	for _, step := range steps {
		t.Run(step.name, func(t *testing.T) {
			client.SetSessionToken(step.token)

			socket := &fakeSocket{}
			client.AttachSocket(socket.send, step.context)

			if len(socket.frames) != 1 {
				t.Fatalf("attach sent %d frames, want only connect", len(socket.frames))
			}

			if got, want := canonical(t, socket.frames[0]), canonical(t, withPageDeltaCaps(goldens[step.golden])); got != want {
				t.Errorf("connect:\n got: %s\nwant: %s", got, want)
			}
		})
	}
}

// TestCloseCodesDriveTokenExpiry runs every closeSequences case through the port's own
// calls. The notification count is the contract; subscriptionErrors is checked where
// the case gives one.
func TestCloseCodesDriveTokenExpiry(t *testing.T) {
	covers("close_codes_drive_token_expiry")

	sequences, _ := loadFixture(t, "ws-frames.json")["closeSequences"].(map[string]any)
	cases, _ := sequences["cases"].([]any)

	if len(cases) == 0 {
		t.Fatal("ws-frames.json has no closeSequences cases")
	}

	for _, entry := range cases {
		testCase, _ := entry.(map[string]any)
		name, _ := testCase["name"].(string)

		t.Run(name, func(t *testing.T) {
			client := NewClient("https://app.example", nil)
			client.SetSessionToken("session-1")

			subscriptionErrors := 0
			client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, func(SubscriptionError) { subscriptionErrors++ }, "")

			// A listener that panics runs first: it must not stop the counting listener
			// behind it, nor the close or frame that notified them from being handled.
			client.OnTokenExpired(func() { panic("listener failure") })

			notifications := 0
			client.OnTokenExpired(func() { notifications++ })

			// An unregistered listener must never run.
			unregistered := 0
			unregister := client.OnTokenExpired(func() { unregistered++ })
			unregister()

			socket := &fakeSocket{}
			credentials := 1

			steps, _ := testCase["steps"].([]any)
			for _, raw := range steps {
				step, _ := raw.(map[string]any)

				if _, ok := step["attach"]; ok {
					client.AttachSocket(socket.send, nil)

					continue
				}

				if closeStep, ok := step["close"].(map[string]any); ok {
					code, _ := closeStep["code"].(float64)
					reason, _ := closeStep["reason"].(string)
					client.DetachSocket(int(code), reason)

					if client.Online() {
						t.Fatalf("client still online after close %d", int(code))
					}

					continue
				}

				if frame, ok := step["frame"]; ok {
					encoded, err := json.Marshal(frame)
					if err != nil {
						t.Fatalf("marshal frame: %v", err)
					}

					if _, err := client.HandleFrame(encoded); err != nil {
						t.Fatalf("handle frame: %v", err)
					}

					continue
				}

				if _, ok := step["credentialChange"]; ok {
					credentials++
					client.SetSessionToken(fmt.Sprintf("session-%d", credentials))

					continue
				}

				t.Fatalf("unknown step %v", step)
			}

			if want, _ := testCase["tokenExpiredNotifications"].(float64); notifications != int(want) {
				t.Errorf("token-expired notifications = %d, want %d", notifications, int(want))
			}

			if unregistered != 0 {
				t.Errorf("unregistered listener ran %d times", unregistered)
			}

			if want, present := testCase["subscriptionErrors"].(float64); present && subscriptionErrors != int(want) {
				t.Errorf("subscription errors = %d, want %d", subscriptionErrors, int(want))
			}
		})
	}
}

// TestWhisperFramesJoinSendAndDeliver checks the three client frames against their
// goldens, then runs every whisper server frame and compares what the topic listeners
// receive with the fixture's delivered list.
func TestWhisperFramesJoinSendAndDeliver(t *testing.T) {
	covers("whisper_frames_join_send_and_deliver")

	fixture := loadFixture(t, "ws-frames.json")
	goldens, _ := fixture["clientFrames"].(map[string]any)
	whisper, _ := fixture["whisperFrames"].(map[string]any)

	if got, want := canonical(t, BuildWhisperSubscribeFrame("room:general")), canonical(t, goldens["whisper-subscribe"]); got != want {
		t.Errorf("whisper_subscribe:\n got: %s\nwant: %s", got, want)
	}

	if got, want := canonical(t, BuildWhisperUnsubscribeFrame("room:general")), canonical(t, goldens["whisper-unsubscribe"]); got != want {
		t.Errorf("whisper_unsubscribe:\n got: %s\nwant: %s", got, want)
	}

	built, err := BuildWhisperFrame("room:general", map[string]any{"text": "hi"})
	if err != nil {
		t.Fatalf("build whisper: %v", err)
	}

	if got, want := canonical(t, built), canonical(t, goldens["whisper-send"]); got != want {
		t.Errorf("whisper:\n got: %s\nwant: %s", got, want)
	}

	client := NewClient("https://app.example", nil)
	if client.Whisper("room:general", map[string]any{"text": "hi"}) {
		t.Fatal("Whisper reported sent with no socket attached")
	}

	socket := &fakeSocket{}
	client.AttachSocket(socket.send, nil)

	if !client.Whisper("room:general", map[string]any{"text": "hi"}) {
		t.Fatal("Whisper reported not sent on an attached socket")
	}

	if got, want := canonical(t, socket.frames[len(socket.frames)-1]), canonical(t, goldens["whisper-send"]); got != want {
		t.Errorf("sent whisper:\n got: %s\nwant: %s", got, want)
	}

	// Joining and leaving an attached socket: the frame goes out at the first listener
	// and at the last, never in between, and a repeated unsubscribe sends nothing.
	joins := NewClient("https://app.example", nil)
	joined := &fakeSocket{}
	joins.AttachSocket(joined.send, nil)

	leaveFirst := joins.WhisperSubscribe("room:general", func(any) {}, nil)
	leaveSecond := joins.WhisperSubscribe("room:general", func(any) {}, nil)

	if len(joined.frames) != 2 || joined.frames[1]["type"] != "whisper_subscribe" {
		t.Fatalf("frames after two listeners = %v, want connect then one whisper_subscribe", joined.frames)
	}

	leaveFirst()

	if len(joined.frames) != 2 {
		t.Fatalf("leaving with a listener still on the topic sent %d frames, want none", len(joined.frames)-2)
	}

	leaveSecond()

	if len(joined.frames) != 3 {
		t.Fatalf("leaving the last listener sent %d frames, want one whisper_unsubscribe", len(joined.frames)-2)
	}

	if got, want := canonical(t, joined.frames[2]), canonical(t, goldens["whisper-unsubscribe"]); got != want {
		t.Errorf("last leave:\n got: %s\nwant: %s", got, want)
	}

	leaveSecond()

	if len(joined.frames) != 3 {
		t.Fatalf("a repeated unsubscribe sent a frame, want none")
	}

	// The topic was forgotten, so the next open rejoins nothing.
	reopened := &fakeSocket{}
	joins.DetachSocket(0, "")
	joins.AttachSocket(reopened.send, nil)

	if len(reopened.frames) != 1 || reopened.frames[0]["type"] != "connect" {
		t.Errorf("reopened socket sent %v, want connect alone", reopened.frames)
	}

	cases, _ := whisper["serverFrames"].([]any)

	for _, entry := range cases {
		testCase, _ := entry.(map[string]any)
		name, _ := testCase["name"].(string)

		t.Run(name, func(t *testing.T) {
			client := NewClient("https://app.example", nil)

			// Joined to room:general only: a frame for room:other must reach nobody here.
			delivered := []any{}

			client.WhisperSubscribe("room:general", func(value any) {
				encoded, err := EncodeWire(value)
				if err != nil {
					t.Fatalf("encode delivered value: %v", err)
				}

				delivered = append(delivered, map[string]any{"topic": "room:general", "value": encoded})
			}, nil)

			raw, err := json.Marshal(testCase["frame"])
			if err != nil {
				t.Fatalf("marshal frame: %v", err)
			}

			if _, err := client.HandleFrame(raw); err != nil {
				t.Fatalf("handle frame: %v", err)
			}

			want := testCase["delivered"]
			if got := canonical(t, delivered); got != canonical(t, want) {
				t.Errorf("delivered:\n got: %s\nwant: %s", got, canonical(t, want))
			}
		})
	}
}

// TestWhisperTopicsRejoinAfterReconnect pins that every joined topic is joined again
// right after connect, on each open, and that a joined room is sent to without waiting
// for an ack.
func TestWhisperTopicsRejoinAfterReconnect(t *testing.T) {
	covers("whisper_topics_rejoin_after_reconnect")

	fixture := loadFixture(t, "ws-frames.json")
	goldens, _ := fixture["clientFrames"].(map[string]any)
	whisper, _ := fixture["whisperFrames"].(map[string]any)

	client := NewClient("https://app.example", nil)
	client.SetClientID("client-test")

	room := client.ConnectRoom("general", func(any) {}, nil)
	defer room.Close()

	if rejoin, _ := whisper["rejoinOnReconnect"].([]any); canonical(t, rejoin) != canonical(t, []string{"room:general"}) {
		t.Fatalf("rejoinOnReconnect = %s, want [room:general]", canonical(t, rejoin))
	}

	for open := 1; open <= 2; open++ {
		socket := &fakeSocket{}
		client.AttachSocket(socket.send, nil)

		if len(socket.frames) != 2 {
			t.Fatalf("open %d sent %d frames, want connect then whisper_subscribe", open, len(socket.frames))
		}

		if got, want := canonical(t, socket.frames[0]), canonical(t, withPageDeltaCaps(goldens["connect"])); got != want {
			t.Errorf("open %d: first frame:\n got: %s\nwant: %s", open, got, want)
		}

		if got, want := canonical(t, socket.frames[1]), canonical(t, goldens["whisper-subscribe"]); got != want {
			t.Errorf("open %d: rejoin:\n got: %s\nwant: %s", open, got, want)
		}

		if !room.Send("hello") {
			t.Errorf("open %d: Send reported not sent on an attached socket", open)
		}

		client.DetachSocket(0, "")
	}
}

// TestAFailedJoinIsRetriedByTheNextListener pins that a join the socket refused is sent again by the
// next listener on the topic, instead of that listener skipping it because the topic looks joined.
func TestAFailedJoinIsRetriedByTheNextListener(t *testing.T) {
	client := NewClient("https://app.example", nil)

	refuseOnce := true
	var joins int

	client.AttachSocket(func(frame map[string]any) error {
		if frame["type"] == "whisper_subscribe" {
			if refuseOnce {
				refuseOnce = false

				return errors.New("write failed")
			}

			joins++
		}

		return nil
	}, nil)

	client.WhisperSubscribe("room:general", func(any) {}, nil)
	client.WhisperSubscribe("room:general", func(any) {}, nil)

	if joins != 1 {
		t.Fatalf("whisper_subscribe frames written after a refused join = %d, want 1 from the second listener", joins)
	}
}

// TestATopicRefusalReachesOnlyThatTopicsOnError pins that an id-less error naming a topic goes to that
// topic's onError and to no other topic's.
func TestATopicRefusalReachesOnlyThatTopicsOnError(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var cursorErrors, typingErrors []SubscriptionError

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { cursorErrors = append(cursorErrors, err) })
	client.WhisperSubscribe("typing", func(any) {}, func(err SubscriptionError) { typingErrors = append(typingErrors, err) })

	frame := `{"code":"NOT_IMPLEMENTED","error":{"code":"NOT_IMPLEMENTED","docsUrl":"https://lunora.sh/docs/errors#not_implemented","message":"unsupported"},"topic":"cursors","type":"error"}`
	if _, err := client.HandleFrame([]byte(frame)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	if want := []SubscriptionError{{Code: "NOT_IMPLEMENTED", Message: "unsupported", DocsURL: "https://lunora.sh/docs/errors#not_implemented"}}; !reflect.DeepEqual(cursorErrors, want) {
		t.Errorf("cursors onError got %v, want %v", cursorErrors, want)
	}

	if len(typingErrors) != 0 {
		t.Errorf("typing onError got %v, want nothing", typingErrors)
	}
}

// TestATopicRefusalReachesALaterListenerUntilTheTopicIsLeft pins that a listener joining a topic the
// shard already refused hears that refusal once, since it sends no join of its own, and that leaving
// the topic forgets it.
func TestATopicRefusalReachesALaterListenerUntilTheTopicIsLeft(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var firstErrors, secondErrors, rejoinedErrors []string

	leaveFirst := client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { firstErrors = append(firstErrors, err.Code) })

	frame := `{"code":"NOT_IMPLEMENTED","error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"cursors","type":"error"}`
	if _, err := client.HandleFrame([]byte(frame)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	leaveSecond := client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { secondErrors = append(secondErrors, err.Code) })

	want := []string{"NOT_IMPLEMENTED"}
	if !reflect.DeepEqual(firstErrors, want) || !reflect.DeepEqual(secondErrors, want) {
		t.Errorf("first onError got %v, second onError got %v, want %v each", firstErrors, secondErrors, want)
	}

	leaveFirst()
	leaveSecond()

	// The topic is joined afresh, so neither its first listener nor a later one hears the old verdict.
	for range 2 {
		client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { rejoinedErrors = append(rejoinedErrors, err.Code) })
	}

	if len(rejoinedErrors) != 0 {
		t.Errorf("a listener on a topic left since its refusal got %v, want nothing", rejoinedErrors)
	}
}

// TestARefusalReadBeforeAReattachIsNotKept pins that a refusal decoded under one socket and routed once
// a re-attach has replaced it is not kept for the topic's later listeners: the replacement answers for
// itself. The routing step is called directly with the generation the frame was read under, because
// the window between decoding and routing cannot be entered from outside.
func TestARefusalReadBeforeAReattachIsNotKept(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var lateErrors []string

	client.WhisperSubscribe("cursors", func(any) {}, func(SubscriptionError) {})
	client.AttachSocket(func(map[string]any) error { return nil }, nil)

	client.mu.Lock()
	readUnder := client.attachGeneration
	client.mu.Unlock()

	client.AttachSocket(func(map[string]any) error { return nil }, nil)

	client.mu.Lock()
	client.whisperRefusedLocked("cursors", SubscriptionError{Code: "NOT_IMPLEMENTED", Message: "unsupported"}, readUnder)
	client.mu.Unlock()

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { lateErrors = append(lateErrors, err.Code) })

	if len(lateErrors) != 0 {
		t.Errorf("a replaced socket's refusal reached a later listener: %v", lateErrors)
	}
}

// TestARefusalReadBeforeAReattachReachesNobody pins that a refusal decoded under one socket and routed
// once a re-attach has replaced it reaches no onError, for either whisper code: the listeners registered
// by then belong to the replacement. The routing step is called directly, as above.
func TestARefusalReadBeforeAReattachReachesNobody(t *testing.T) {
	for _, code := range []string{"NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"} {
		t.Run(code, func(t *testing.T) {
			client := NewClient("https://app.example", nil)

			var heard []string

			onError := func(err SubscriptionError) { heard = append(heard, err.Code) }

			client.WhisperSubscribe("cursors", func(any) {}, onError)
			client.AttachSocket(func(map[string]any) error { return nil }, nil)

			client.mu.Lock()
			readUnder := client.attachGeneration
			client.mu.Unlock()

			client.AttachSocket(func(map[string]any) error { return nil }, nil)

			client.mu.Lock()
			listeners := client.whisperRefusedLocked("cursors", SubscriptionError{Code: code, Message: "refused"}, readUnder)
			client.mu.Unlock()

			client.deliverWhisperRefusal(listeners, SubscriptionError{Code: code, Message: "refused"}, readUnder)

			client.WhisperSubscribe("cursors", func(any) {}, onError)

			if len(heard) != 0 {
				t.Errorf("a replaced socket's %s reached a listener: %v", code, heard)
			}
		})
	}
}

// TestOnlyNotImplementedIsATopicVerdict pins that the cap refusal reaches every topic even when the frame
// names one, and is not kept, and that any other id-less code reaches no whisper onError.
func TestOnlyNotImplementedIsATopicVerdict(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var cursorErrors, typingErrors, lateErrors []string

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { cursorErrors = append(cursorErrors, err.Code) })
	client.WhisperSubscribe("typing", func(any) {}, func(err SubscriptionError) { typingErrors = append(typingErrors, err.Code) })

	if _, err := client.HandleFrame([]byte(`{"error":{"code":"INTERNAL","message":"boom"},"topic":"cursors","type":"error"}`)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { lateErrors = append(lateErrors, err.Code) })

	if _, err := client.HandleFrame([]byte(`{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"topic":"cursors","type":"error"}`)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { lateErrors = append(lateErrors, err.Code) })

	want := []string{"TOO_MANY_WHISPER_TOPICS"}
	if !reflect.DeepEqual(cursorErrors, want) || !reflect.DeepEqual(typingErrors, want) || !reflect.DeepEqual(lateErrors, want) {
		t.Errorf("got %v, %v and %v, want %v each", cursorErrors, typingErrors, lateErrors, want)
	}
}

// TestTheTopicCapRefusalReachesEveryTopicUntilItIsLeft pins that the topic-less cap refusal goes to every
// joined topic's onError, that a left topic's onError is gone with it, and that an id-less error that is
// not a whisper verdict reaches none.
func TestTheTopicCapRefusalReachesEveryTopicUntilItIsLeft(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var cursorErrors, typingErrors, roomErrors []string

	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { cursorErrors = append(cursorErrors, err.Code) })
	leaveTyping := client.WhisperSubscribe("typing", func(any) {}, func(err SubscriptionError) { typingErrors = append(typingErrors, err.Code) })
	client.ConnectRoom("general", func(any) {}, func(err SubscriptionError) { roomErrors = append(roomErrors, err.Code) })
	leaveTyping()

	for _, frame := range []string{
		`{"code":"TOO_MANY_WHISPER_TOPICS","error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}`,
		`{"error":{"code":"INTERNAL","message":"boom"},"type":"error"}`,
	} {
		if _, err := client.HandleFrame([]byte(frame)); err != nil {
			t.Fatalf("handle frame: %v", err)
		}
	}

	want := []string{"TOO_MANY_WHISPER_TOPICS"}
	if !reflect.DeepEqual(cursorErrors, want) || !reflect.DeepEqual(roomErrors, want) {
		t.Errorf("cursors onError got %v, room onError got %v, want %v each", cursorErrors, roomErrors, want)
	}

	if len(typingErrors) != 0 {
		t.Errorf("a left topic's onError got %v, want nothing", typingErrors)
	}
}

// TestARefusalSkipsAListenerAnEarlierOnErrorRemoved pins that a refusal fanned out to several listeners
// does not reach one that an earlier listener's onError removed before its turn.
func TestARefusalSkipsAListenerAnEarlierOnErrorRemoved(t *testing.T) {
	for _, code := range []string{"NOT_IMPLEMENTED", "TOO_MANY_WHISPER_TOPICS"} {
		client := NewClient("https://app.example", nil)

		var leaveSecond Unsubscribe

		var secondErrors []string

		client.WhisperSubscribe("cursors", func(any) {}, func(SubscriptionError) { leaveSecond() })
		leaveSecond = client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { secondErrors = append(secondErrors, err.Code) })

		frame := `{"error":{"code":"` + code + `","message":"refused"},"topic":"cursors","type":"error"}`
		if _, err := client.HandleFrame([]byte(frame)); err != nil {
			t.Fatalf("handle frame: %v", err)
		}

		if len(secondErrors) != 0 {
			t.Errorf("%s: a listener removed before its turn got %v, want nothing", code, secondErrors)
		}
	}
}

// TestARefusalOnErrorCanCloseItsOwnRoom pins that an onError closing its own room returns, and the room
// hears nothing later.
func TestARefusalOnErrorCanCloseItsOwnRoom(t *testing.T) {
	client := NewClient("https://app.example", nil)
	frame := []byte(`{"code":"TOO_MANY_WHISPER_TOPICS","error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}`)

	var heard []string

	var room *Room

	room = client.ConnectRoom("cursors", func(any) {}, func(err SubscriptionError) {
		heard = append(heard, err.Code)
		room.Close()
	})

	for range 2 {
		if _, err := client.HandleFrame(frame); err != nil {
			t.Fatalf("handle frame: %v", err)
		}
	}

	if want := []string{"TOO_MANY_WHISPER_TOPICS"}; !reflect.DeepEqual(heard, want) {
		t.Errorf("a room its own onError closed heard %v, want %v", heard, want)
	}
}

// TestACloseOnAnotherGoroutineWaitsForACheckedRefusal closes a room on another goroutine while its
// refusal is between the registration check and onError. The close must not return before the callback
// has run: once it has, the caller tears down what the callback uses. The dispatcher is held at that
// point until the close is waiting for it, or has returned.
func TestACloseOnAnotherGoroutineWaitsForACheckedRefusal(t *testing.T) {
	client := NewClient("https://app.example", nil)
	checked := make(chan struct{})
	closeWaitingOrReturned := make(chan struct{})
	closerDone := make(chan struct{})

	var releaseOnce sync.Once

	release := func() { releaseOnce.Do(func() { close(closeWaitingOrReturned) }) }

	var closeReturned atomic.Bool

	var heardAfterClose []bool

	room := client.ConnectRoom("cursors", func(any) {}, func(SubscriptionError) {
		heardAfterClose = append(heardAfterClose, closeReturned.Load())
	})
	client.whisperRefusalChecked = func() {
		close(checked)
		<-closeWaitingOrReturned
	}
	client.whisperLeaveAwaitingRefusal = release

	go func() {
		defer close(closerDone)

		<-checked
		room.Close()
		closeReturned.Store(true)
		release()
	}()

	if _, err := client.HandleFrame([]byte(`{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}`)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	<-closerDone

	if want := []bool{false}; !reflect.DeepEqual(heardAfterClose, want) {
		t.Errorf("a refusal checked before a close on another goroutine heard (after close) %v, want %v", heardAfterClose, want)
	}
}

// TestAnotherClientsRefusalCallbackWaitsForACheckedRefusal closes a room of client b from client a's
// refusal callback while b's refusal is between the registration check and onError on another
// goroutine. Being inside a's fan-out says nothing about b's: the close must wait for b's callback
// like any other close from outside it.
func TestAnotherClientsRefusalCallbackWaitsForACheckedRefusal(t *testing.T) {
	a := NewClient("https://app.example", nil)
	b := NewClient("https://app.example", nil)
	checked := make(chan struct{})
	closeWaitingOrReturned := make(chan struct{})
	bDone := make(chan struct{})

	var releaseOnce sync.Once

	release := func() { releaseOnce.Do(func() { close(closeWaitingOrReturned) }) }

	var closeReturned atomic.Bool

	var heardAfterClose []bool

	room := b.ConnectRoom("cursors", func(any) {}, func(SubscriptionError) {
		heardAfterClose = append(heardAfterClose, closeReturned.Load())
	})
	b.whisperRefusalChecked = func() {
		close(checked)
		<-closeWaitingOrReturned
	}
	b.whisperLeaveAwaitingRefusal = release

	a.ConnectRoom("typing", func(any) {}, func(SubscriptionError) {
		room.Close()
		closeReturned.Store(true)
		release()
	})

	frame := []byte(`{"error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}`)

	go func() {
		defer close(bDone)

		if _, err := b.HandleFrame(frame); err != nil {
			t.Errorf("handle frame on b: %v", err)
		}
	}()

	<-checked

	if _, err := a.HandleFrame(frame); err != nil {
		t.Fatalf("handle frame on a: %v", err)
	}

	<-bDone

	if want := []bool{false}; !reflect.DeepEqual(heardAfterClose, want) {
		t.Errorf("b's refusal checked before a's callback closed its room heard (after close) %v, want %v", heardAfterClose, want)
	}
}

// TestRefusalsOnTwoGoroutinesClosingEachOthersRoomBothFinish delivers refusals for two rooms of one client
// on two goroutines, and each callback, once the other has started, closes the other's room. A close made
// inside one of the client's refusal callbacks does not wait for the other room's callback, which waits on
// its own close: both deliveries return, and both rooms are left.
func TestRefusalsOnTwoGoroutinesClosingEachOthersRoomBothFinish(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var sentMu sync.Mutex

	var left []string

	client.AttachSocket(func(frame map[string]any) error {
		if frame["type"] == "whisper_unsubscribe" {
			sentMu.Lock()
			left = append(left, frame["topic"].(string))
			sentMu.Unlock()
		}

		return nil
	}, nil)

	var started sync.WaitGroup

	started.Add(2)

	rooms := make([]*Room, 2)

	for index, name := range []string{"a", "b"} {
		other := 1 - index
		rooms[index] = client.ConnectRoom(name, func(any) {}, func(SubscriptionError) {
			started.Done()
			started.Wait()
			rooms[other].Close()
		})
	}

	var deliveries sync.WaitGroup

	for _, topic := range []string{"room:a", "room:b"} {
		deliveries.Add(1)

		go func() {
			defer deliveries.Done()

			frame := `{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"` + topic + `","type":"error"}`
			if _, err := client.HandleFrame([]byte(frame)); err != nil {
				t.Errorf("handle frame: %v", err)
			}
		}()
	}

	deliveries.Wait()

	sort.Strings(left)

	if want := []string{"room:a", "room:b"}; !reflect.DeepEqual(left, want) {
		t.Errorf("left %v, want %v", left, want)
	}
}

// TestARefusalCallbackCanWaitForAWorkerHandlingAnotherRefusal hands a refusal for room b to a worker
// goroutine from room a's refusal callback and waits for it. The worker's delivery must not wait for a's
// callback to return.
func TestARefusalCallbackCanWaitForAWorkerHandlingAnotherRefusal(t *testing.T) {
	client := NewClient("https://app.example", nil)
	bFrame := []byte(`{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"room:b","type":"error"}`)

	var heard []string

	var workerReturned bool

	client.ConnectRoom("a", func(any) {}, func(SubscriptionError) {
		heard = append(heard, "a")
		worker := make(chan struct{})

		go func() {
			defer close(worker)

			if _, err := client.HandleFrame(bFrame); err != nil {
				t.Errorf("handle frame on the worker: %v", err)
			}

			workerReturned = true
		}()

		<-worker
	})
	client.ConnectRoom("b", func(any) {}, func(SubscriptionError) { heard = append(heard, "b") })

	if _, err := client.HandleFrame([]byte(`{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"room:a","type":"error"}`)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	if want := []string{"a", "b"}; !reflect.DeepEqual(heard, want) || !workerReturned {
		t.Errorf("heard %v, worker returned %v, want %v and true", heard, workerReturned, want)
	}
}

// TestARefusalSkipsAListenerOnceANewSocketIsAttached attaches a new socket from the first listener's
// refusal callback. The second listener survives the reconnect and is rejoined by the new socket, so the
// old socket's refusal must not reach it.
func TestARefusalSkipsAListenerOnceANewSocketIsAttached(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var secondErrors []string

	client.AttachSocket(func(map[string]any) error { return nil }, nil)
	client.WhisperSubscribe("cursors", func(any) {}, func(SubscriptionError) {
		client.AttachSocket(func(map[string]any) error { return nil }, nil)
	})
	client.WhisperSubscribe("cursors", func(any) {}, func(err SubscriptionError) { secondErrors = append(secondErrors, err.Code) })

	if _, err := client.HandleFrame([]byte(`{"error":{"code":"NOT_IMPLEMENTED","message":"unsupported"},"topic":"cursors","type":"error"}`)); err != nil {
		t.Fatalf("handle frame: %v", err)
	}

	if len(secondErrors) != 0 {
		t.Errorf("a listener rejoined by a new socket heard the old socket's refusal: %v", secondErrors)
	}
}

// TestAPanickingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame pins that one topic's onError panicking
// neither keeps the socket-wide cap refusal from another topic's onError nor escapes HandleFrame, so the
// next frame is still handled.
func TestAPanickingOnErrorDoesNotStopTheCapRefusalOrTheNextFrame(t *testing.T) {
	client := NewClient("https://app.example", nil)

	var heard []any

	client.WhisperSubscribe("cursors", func(any) {}, func(SubscriptionError) { panic("application onError failed") })
	client.WhisperSubscribe("typing", func(value any) { heard = append(heard, value) }, func(err SubscriptionError) { heard = append(heard, err.Code) })

	for _, frame := range []string{
		`{"code":"TOO_MANY_WHISPER_TOPICS","error":{"code":"TOO_MANY_WHISPER_TOPICS","message":"cap reached"},"type":"error"}`,
		`{"data":"hi","topic":"typing","type":"whisper"}`,
	} {
		if _, err := client.HandleFrame([]byte(frame)); err != nil {
			t.Fatalf("handle frame: %v", err)
		}
	}

	if want := []any{"TOO_MANY_WHISPER_TOPICS", "hi"}; !reflect.DeepEqual(heard, want) {
		t.Errorf("typing heard %v, want %v", heard, want)
	}
}

// TestAFailedConnectNeverMakesA4003ARefusal pins that a socket whose connect write failed belongs to no
// credential generation, so the 4003 that closes it is not reported as a refusal of the current credential.
func TestAFailedConnectNeverMakesA4003ARefusal(t *testing.T) {
	client := NewClient("https://app.example", nil)

	notified := 0
	client.OnTokenExpired(func() { notified++ })

	client.AttachSocket(func(map[string]any) error { return errors.New("connect write failed") }, nil)
	client.DetachSocket(4003, "refused")

	if notified != 0 {
		t.Fatalf("token-expiry notified %d times for a socket that never attached, want 0", notified)
	}
}

// A resend that cannot reach the socket leaves the subscription frozen: the replay that
// would re-apply the dropped change never went out, so a later delta must still be ignored
// rather than moving the resume cursor past it.
func TestAFailedResendKeepsTheSubscriptionFrozen(t *testing.T) {
	var published int

	client := NewClient("https://app.example", nil)
	client.AttachSocket(func(map[string]any) error { return nil }, nil)
	client.Subscribe("messages:list", map[string]any{}, func(any) { published++ }, nil, "")

	deliverAll(t, client, []any{
		map[string]any{"id": "sub_1", "type": "data", "data": []any{map[string]any{"_id": "m1", "text": "one"}}, "cursor": float64(5), "epoch": "e1"},
		// An update without its row cannot merge, so the subscription freezes.
		map[string]any{"id": "sub_1", "type": "delta", "delta": map[string]any{"key": "m1", "op": "update", "table": "messages"}},
	})

	client.AttachSocket(func(frame map[string]any) error {
		if frame["type"] == "connect" {
			return nil
		}

		return errors.New("socket closed")
	}, nil)

	if err := client.ResendSubscriptions(); err == nil {
		t.Fatal("resend succeeded over a socket that refuses the frame")
	}

	published = 0

	deliverAll(t, client, []any{
		map[string]any{"id": "sub_1", "type": "delta", "delta": map[string]any{"key": "m1", "op": "update", "row": map[string]any{"_id": "m1", "text": "ONE"}, "table": "messages"}, "cursor": float64(9), "epoch": "e1"},
	})

	if published != 0 {
		t.Errorf("a delta after a failed resend published %d times, want 0 — the freeze was lost", published)
	}

	client.mu.Lock()
	cursor := client.subscriptions["sub_1"].cursor
	client.mu.Unlock()

	if cursor != float64(5) {
		t.Errorf("resume cursor = %v after the failed resend, want 5", cursor)
	}
}
