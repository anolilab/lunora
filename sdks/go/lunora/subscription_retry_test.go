package lunora

// The live-query retry hint: a query error's retryAfterMs schedules exactly one cold
// re-subscribe, which the caller fires through RetryDueSubscriptions. Checked against
// the subscriptionRetry golden in protocol/fixtures/ws-frames.json.

import (
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"
)

// subscriptionRetryFixture returns the subscriptionRetry golden.
func subscriptionRetryFixture(t *testing.T) map[string]any {
	t.Helper()

	golden, _ := loadFixture(t, "ws-frames.json")["subscriptionRetry"].(map[string]any)
	if golden == nil {
		t.Fatal("ws-frames.json has no subscriptionRetry group")
	}

	return golden
}

// feedFrame delivers one server frame through the wire path the socket read loop uses.
func feedFrame(t *testing.T, client *Client, frame any) {
	t.Helper()

	raw, err := json.Marshal(frame)
	if err != nil {
		t.Fatal(err)
	}

	if _, err := client.HandleFrame(raw); err != nil {
		t.Fatal(err)
	}
}

// normalise round-trips a value through JSON so numbers and nested maps compare alike.
func normalise(t *testing.T, value any) any {
	t.Helper()

	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}

	var out any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}

	return out
}

// openSubscribed returns a client with sub_1 subscribed on an attached socket, holding
// the golden seed frame and nothing else. sent receives the frames written after the
// seed; errs, when non-nil, receives every error the subscription's callback sees.
func openSubscribed(t *testing.T, retry map[string]any, sent *[]map[string]any, errs *[]SubscriptionError) *Client {
	t.Helper()

	client := NewClient("https://app.example", nil)
	client.AttachSocket(recordSubscriptionFrames(sent), nil)

	var onError ErrorHandler

	if errs != nil {
		onError = func(err SubscriptionError) { *errs = append(*errs, err) }
	}

	client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, onError, "")
	feedFrame(t, client, retry["seedFrame"])
	*sent = nil

	return client
}

// hinted returns openSubscribed with the golden hint delivered, so a retry is pending.
func hinted(t *testing.T, retry map[string]any, sent *[]map[string]any) *Client {
	t.Helper()

	client := openSubscribed(t, retry, sent, nil)
	feedFrame(t, client, retry["hintFrame"])

	if _, ok := client.NextSubscriptionRetryAt(); !ok {
		t.Fatal("the golden hint must schedule a retry")
	}

	return client
}

func TestSubscriptionRetryColdResubscribeAtTheHint(t *testing.T) {
	covers("subscription_retry_hint_resubscribes_once")

	retry := subscriptionRetryFixture(t)
	delay := time.Duration(retry["retryAfterMs"].(float64)) * time.Millisecond

	var sent []map[string]any

	client := openSubscribed(t, retry, &sent, nil)

	t0 := time.Now()

	feedFrame(t, client, retry["hintFrame"])

	t1 := time.Now()

	due, ok := client.NextSubscriptionRetryAt()
	if !ok {
		t.Fatal("the hint must schedule a retry")
	}

	if due.Before(t0.Add(delay)) || due.After(t1.Add(delay)) {
		t.Fatalf("retry due at %v, want between %v and %v", due, t0.Add(delay), t1.Add(delay))
	}

	if n, err := client.RetryDueSubscriptions(due.Add(-time.Millisecond)); err != nil || n != 0 || len(sent) != 0 {
		t.Fatalf("before the deadline: n=%d err=%v sent=%d, want nothing sent", n, err, len(sent))
	}

	if n, err := client.RetryDueSubscriptions(due); err != nil || n != 1 {
		t.Fatalf("at the deadline: n=%d err=%v, want exactly one frame", n, err)
	}

	if len(sent) != 1 {
		t.Fatalf("sent %d frames, want 1", len(sent))
	}

	if !reflect.DeepEqual(normalise(t, sent[0]), normalise(t, retry["retryFrame"])) {
		t.Fatalf("retry frame = %v, want the cold subscribe golden %v", sent[0], retry["retryFrame"])
	}

	if n, _ := client.RetryDueSubscriptions(due.Add(60 * time.Second)); n != 0 {
		t.Fatalf("a fired retry fired again: n=%d", n)
	}

	if _, ok := client.NextSubscriptionRetryAt(); ok {
		t.Fatal("no retry may remain pending once it has fired")
	}
}

func TestSubscriptionRetryLateHintWithoutASocketSchedulesNothing(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	// Attach clears pending retries, so one armed with no socket could never fire and would keep
	// NextSubscriptionRetryAt reporting a passed deadline.
	client := NewClient("https://app.example", nil)
	client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, nil, "")
	feedFrame(t, client, retry["seedFrame"])
	feedFrame(t, client, retry["hintFrame"])

	if _, ok := client.NextSubscriptionRetryAt(); ok {
		t.Fatal("a hint with no socket attached must not arm a retry")
	}

	t.Run("detach", func(t *testing.T) {
		var sent []map[string]any

		client := openSubscribed(t, retry, &sent, nil)
		client.DetachSocket(0, "")
		feedFrame(t, client, retry["hintFrame"])

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatal("a hint arriving after detach must not arm a retry")
		}
	})

	t.Run("close", func(t *testing.T) {
		var sent []map[string]any

		client := openSubscribed(t, retry, &sent, nil)
		client.Close()
		feedFrame(t, client, retry["hintFrame"])

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatal("a hint arriving after close must not arm a retry")
		}
	})
}

func TestSubscriptionRetryHintLeavesErrorCallbackAsBefore(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	var (
		sent []map[string]any
		errs []SubscriptionError
	)

	client := openSubscribed(t, retry, &sent, &errs)
	feedFrame(t, client, retry["hintFrame"])

	if len(errs) != 1 {
		t.Fatalf("error callback fired %d times, want 1", len(errs))
	}

	if errs[0].Code != "SUBSCRIPTION_REFRESH_FAILED" {
		t.Fatalf("error code = %q, want SUBSCRIPTION_REFRESH_FAILED", errs[0].Code)
	}
}

func TestSubscriptionRetryLaterHintReplaces(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	var sent []map[string]any

	client := hinted(t, retry, &sent)

	first, _ := client.NextSubscriptionRetryAt()

	feedFrame(t, client, retry["laterHintFrame"])

	second, ok := client.NextSubscriptionRetryAt()
	if !ok {
		t.Fatal("the later hint must leave a retry pending")
	}

	if !second.After(first) {
		t.Fatalf("later hint due %v, want after the first %v", second, first)
	}

	if n, _ := client.RetryDueSubscriptions(first); n != 0 || len(sent) != 0 {
		t.Fatalf("the replaced retry fired at its old deadline: n=%d sent=%d", n, len(sent))
	}

	if n, _ := client.RetryDueSubscriptions(second); n != 1 {
		t.Fatalf("the replacing retry must fire at its new deadline: n=%d", n)
	}
}

func TestSubscriptionRetryAnsweringFramesCancel(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	for _, entry := range retry["cancelFrames"].([]any) {
		cancel := entry.(map[string]any)
		name, _ := cancel["name"].(string)

		t.Run(name, func(t *testing.T) {
			var sent []map[string]any

			client := hinted(t, retry, &sent)

			feedFrame(t, client, cancel["frame"])

			if _, ok := client.NextSubscriptionRetryAt(); ok {
				t.Fatalf("a %s frame must cancel the pending retry", name)
			}

			if n, _ := client.RetryDueSubscriptions(time.Now().Add(60 * time.Second)); n != 0 || len(sent) != 0 {
				t.Fatalf("a cancelled retry sent: n=%d sent=%d", n, len(sent))
			}
		})
	}
}

func TestSubscriptionRetryFramesWithoutAValidHintScheduleNothing(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	for _, entry := range retry["noRetryFrames"].([]any) {
		rejected := entry.(map[string]any)
		name, _ := rejected["name"].(string)

		t.Run(name, func(t *testing.T) {
			var sent []map[string]any

			client := openSubscribed(t, retry, &sent, nil)

			feedFrame(t, client, rejected["frame"])

			if _, ok := client.NextSubscriptionRetryAt(); ok {
				t.Fatalf("a %s error must schedule no retry", name)
			}
		})
	}
}

func TestSubscriptionRetryUnsubscribeAndSocketChangesCancel(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	assertCancelled := func(t *testing.T, client *Client) {
		t.Helper()

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatal("the pending retry must be cancelled")
		}
	}

	t.Run("unsubscribe", func(t *testing.T) {
		var sent []map[string]any

		client := NewClient("https://app.example", nil)
		client.AttachSocket(recordSubscriptionFrames(&sent), nil)

		unsubscribe := client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, nil, "")
		feedFrame(t, client, retry["seedFrame"])
		feedFrame(t, client, retry["hintFrame"])
		unsubscribe()

		assertCancelled(t, client)
	})

	t.Run("detach", func(t *testing.T) {
		var sent []map[string]any

		client := hinted(t, retry, &sent)
		client.DetachSocket(0, "")

		assertCancelled(t, client)
	})

	t.Run("attach", func(t *testing.T) {
		var sent []map[string]any

		client := hinted(t, retry, &sent)
		client.AttachSocket(recordSubscriptionFrames(&sent), nil)

		assertCancelled(t, client)
	})

	t.Run("close", func(t *testing.T) {
		var sent []map[string]any

		client := hinted(t, retry, &sent)
		client.Close()

		assertCancelled(t, client)
	})
}

func TestSubscriptionRetryHintIsClampedToMaxRetryAfter(t *testing.T) {
	retry := subscriptionRetryFixture(t)

	var sent []map[string]any

	client := openSubscribed(t, retry, &sent, nil)

	t0 := time.Now()

	hint := map[string]any{"code": "SUBSCRIPTION_REFRESH_FAILED", "message": "refresh failed", "retryAfterMs": 3600000}
	feedFrame(t, client, map[string]any{"id": "sub_1", "type": "error", "error": hint})

	t1 := time.Now()

	due, ok := client.NextSubscriptionRetryAt()
	if !ok {
		t.Fatal("a clamped hint must still schedule a retry")
	}

	capDelay := time.Duration(MaxRetryAfterMs) * time.Millisecond
	if due.Before(t0.Add(capDelay)) || due.After(t1.Add(capDelay)) {
		t.Fatalf("retry due at %v, want the %v cap between %v and %v", due, capDelay, t0.Add(capDelay), t1.Add(capDelay))
	}
}

// twoHinted returns an attached client whose sub_1 and sub_2 each hold a pending retry,
// writing through send.
func twoHinted(t *testing.T, send FrameSender) (*Client, time.Time) {
	t.Helper()

	client := NewClient("https://app.example", nil)
	client.AttachSocket(send, nil)

	for _, channel := range []string{"a", "b"} {
		client.Subscribe("messages:list", map[string]any{"channel": channel}, func(any) {}, nil, "")
	}

	for _, id := range []string{"sub_1", "sub_2"} {
		feedFrame(t, client, map[string]any{
			"id":    id,
			"type":  "error",
			"error": map[string]any{"code": "SUBSCRIPTION_REFRESH_FAILED", "message": "refresh failed", "retryAfterMs": 5000},
		})
	}

	return client, time.Now().Add(10 * time.Second)
}

func TestSubscriptionRetryFailedWriteIsReturnedAndKeepsUnsentRetriesDue(t *testing.T) {
	failing := false
	subscribes := 0
	writeFailed := errors.New("socket write failed")

	client, later := twoHinted(t, func(frame map[string]any) error {
		if frame["type"] != "subscribe" {
			return nil
		}

		if failing {
			failing = false

			return writeFailed
		}

		subscribes++

		return nil
	})

	subscribes = 0
	failing = true

	if n, err := client.RetryDueSubscriptions(later); !errors.Is(err, writeFailed) || n != 0 {
		t.Fatalf("failed write: n=%d err=%v, want 0 and the sender's error", n, err)
	}

	if n, err := client.RetryDueSubscriptions(later); err != nil || n != 2 {
		t.Fatalf("after a failed write: n=%d err=%v, want both retries still due", n, err)
	}

	if subscribes != 2 {
		t.Fatalf("subscribes written = %d, want 2", subscribes)
	}
}

func TestSubscriptionRetryStopsWhenTheSocketDetachesMidBatch(t *testing.T) {
	var client *Client

	subscribes := 0
	armed := false

	client, later := twoHinted(t, func(frame map[string]any) error {
		if frame["type"] != "subscribe" || !armed {
			return nil
		}

		subscribes++
		// The first write's failure path detaches the socket before the second is sent.
		client.DetachSocket(1006, "")

		return nil
	})

	armed = true

	if n, _ := client.RetryDueSubscriptions(later); n != 1 || subscribes != 1 {
		t.Fatalf("n=%d subscribes=%d, want 1 and 1: a detached socket takes no more retries", n, subscribes)
	}
}

// handleRaw delivers one server frame given as JSON text.
func handleRaw(t *testing.T, client *Client, raw string) {
	t.Helper()

	if _, err := client.HandleFrame([]byte(raw)); err != nil {
		t.Fatal(err)
	}
}

func TestSubscriptionRetryUndecodableDeltaKeepsTheRetry(t *testing.T) {
	var sent []map[string]any

	client := hinted(t, subscriptionRetryFixture(t), &sent)
	handleRaw(t, client, `{"cursor":13,"delta":["`+Tag+`","bigint","not-a-number"],"id":"sub_1","type":"delta"}`)

	if _, ok := client.NextSubscriptionRetryAt(); !ok {
		t.Fatal("a delta that was not applied answers nothing, so the retry must stay pending")
	}
}

func TestSubscriptionRetrySettledThatCutsOffARunKeepsTheRetry(t *testing.T) {
	var sent []map[string]any

	retry := subscriptionRetryFixture(t)
	client := openSubscribed(t, retry, &sent, nil)
	handleRaw(t, client, `{"cursor":13,"data":[{"_id":"m1"}],"epoch":"e1","id":"sub_1","type":"data"}`)
	feedFrame(t, client, retry["hintFrame"])
	handleRaw(t, client, `{"delta":{"key":"m2","op":"insert","row":{"_id":"m2"},"table":"messages"},"id":"sub_1","more":true,"type":"delta"}`)

	// The settled freezes the subscription, so the retry's snapshot is the only thing that recovers it.
	handleRaw(t, client, `{"cursor":14,"epoch":"e1","id":"sub_1","type":"settled"}`)

	if _, ok := client.NextSubscriptionRetryAt(); !ok {
		t.Fatal("a settled that freezes the subscription must keep the retry")
	}

	handleRaw(t, client, `{"cursor":14,"epoch":"e1","id":"sub_1","type":"resume"}`)

	if _, ok := client.NextSubscriptionRetryAt(); !ok {
		t.Fatal("a resume a frozen subscription ignores must keep the retry")
	}
}

// rateLimitFixture returns the rateLimitRetry golden.
func rateLimitFixture(t *testing.T) map[string]any {
	t.Helper()

	golden, _ := loadFixture(t, "ws-frames.json")["rateLimitRetry"].(map[string]any)
	if golden == nil {
		t.Fatal("ws-frames.json has no rateLimitRetry group")
	}

	return golden
}

// openLimited returns an attached client holding sub_1 (kind "query") or shape_1 (kind
// "shape"), and the errors its callback heard. A resumed shape has applied the shape poke
// sequence first. sent is emptied before it is returned.
func openLimited(t *testing.T, kind string, resume bool, sent *[]map[string]any, errs *[]SubscriptionError) *Client {
	t.Helper()

	client := NewClient("https://app.example", nil)
	client.AttachSocket(recordSubscriptionFrames(sent), nil)

	onError := func(err SubscriptionError) { *errs = append(*errs, err) }

	if kind == "query" {
		client.Subscribe("messages:list", map[string]any{"channel": "general"}, func(any) {}, onError, "")
	} else {
		client.SubscribeShape("roomMessages", map[string]any{"room": "general"}, func([]any) {}, onError)

		if resume {
			shape, _ := loadFixture(t, "ws-frames.json")["shape"].(map[string]any)
			for _, frame := range shape["pokeSequence"].([]any) {
				feedFrame(t, client, frame)
			}
		}
	}

	*sent = nil

	return client
}

func limitedFrames(golden map[string]any, kind string, resume bool) (refusal any, retry any) {
	if kind == "query" {
		return golden["queryRefusalFrame"], golden["queryRetryFrame"]
	}

	if resume {
		return golden["shapeRefusalFrame"], golden["shapeResumeRetryFrame"]
	}

	return golden["shapeRefusalFrame"], golden["shapeColdRetryFrame"]
}

func TestRefusedSubscribeIsRetriedAtTheHint(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)
	delay := time.Duration(golden["retryAfterMs"].(float64)) * time.Millisecond

	for _, probe := range []struct {
		kind   string
		resume bool
	}{{"query", false}, {"shape", false}, {"shape", true}} {
		var (
			sent []map[string]any
			errs []SubscriptionError
		)

		client := openLimited(t, probe.kind, probe.resume, &sent, &errs)
		refusal, retry := limitedFrames(golden, probe.kind, probe.resume)
		t0 := time.Now()

		feedFrame(t, client, refusal)

		t1 := time.Now()

		due, ok := client.NextSubscriptionRetryAt()
		if !ok {
			t.Fatalf("%v: the refusal must schedule a retry", probe)
		}

		if len(errs) != 1 || errs[0].Code != "TOO_MANY_FRAMES" {
			t.Fatalf("%v: the refusal must still reach the subscriber once, got %v", probe, errs)
		}

		if due.Before(t0.Add(delay)) || due.After(t1.Add(delay)) {
			t.Fatalf("%v: retry due at %v, want between %v and %v", probe, due, t0.Add(delay), t1.Add(delay))
		}

		if n, err := client.RetryDueSubscriptions(due.Add(-time.Millisecond)); err != nil || n != 0 || len(sent) != 0 {
			t.Fatalf("%v: before the hint: n=%d err=%v sent=%d", probe, n, err, len(sent))
		}

		if n, err := client.RetryDueSubscriptions(due); err != nil || n != 1 || len(sent) != 1 {
			t.Fatalf("%v: at the hint: n=%d err=%v sent=%d, want one frame", probe, n, err, len(sent))
		}

		if !reflect.DeepEqual(normalise(t, sent[0]), normalise(t, retry)) {
			t.Fatalf("%v: retry frame = %v, want %v", probe, sent[0], retry)
		}

		if n, _ := client.RetryDueSubscriptions(due.Add(time.Minute)); n != 0 {
			t.Fatalf("%v: a fired retry fired again", probe)
		}

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatalf("%v: nothing may remain pending once it has fired", probe)
		}
	}
}

// An app-level TOO_MANY_REQUESTS (a refresh failure that carries the app's own limiter's code) is a
// refresh-failure hint, not the shard's frame-budget refusal: it is reported every time and its retry
// is never ended by the bound.
func TestAppLevelRateLimitIsNotCountedAsAFrameRefusal(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)
	attempts := int(golden["maxAttempts"].(float64)) + 2

	for _, kind := range []string{"query", "shape"} {
		var (
			sent []map[string]any
			errs []SubscriptionError
		)

		client := openLimited(t, kind, false, &sent, &errs)
		_, retry := limitedFrames(golden, kind, false)
		refusal := golden["queryAppRefusalFrame"]

		if kind == "shape" {
			refusal = golden["shapeAppRefusalFrame"]
		}

		for range attempts {
			feedFrame(t, client, refusal)

			due, ok := client.NextSubscriptionRetryAt()
			if !ok {
				t.Fatalf("%s: an app-level refusal's hint must always schedule a retry", kind)
			}

			if n, err := client.RetryDueSubscriptions(due); err != nil || n != 1 {
				t.Fatalf("%s: n=%d err=%v", kind, n, err)
			}
		}

		if len(sent) != attempts || !reflect.DeepEqual(normalise(t, sent[attempts-1]), normalise(t, retry)) {
			t.Fatalf("%s: sent %d frames, want %d re-sends of %v", kind, len(sent), attempts, retry)
		}

		if len(errs) != attempts {
			t.Fatalf("%s: reported %d times, want %d", kind, len(errs), attempts)
		}

		for _, err := range errs {
			if err.Code != "TOO_MANY_REQUESTS" {
				t.Fatalf("%s: error code = %q, want TOO_MANY_REQUESTS", kind, err.Code)
			}
		}
	}
}

// The app's own limiter refusing a subscription's seed arrives with no hint: it is reported once and
// nothing is scheduled.
func TestAppLevelRateLimitWithoutAHintIsReportedOnce(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)

	for _, probe := range []struct{ kind, key string }{{"query", "queryAppSeedRefusalFrame"}, {"shape", "shapeAppSeedRefusalFrame"}} {
		var (
			sent []map[string]any
			errs []SubscriptionError
		)

		client := openLimited(t, probe.kind, false, &sent, &errs)

		feedFrame(t, client, golden[probe.key])

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatalf("%s: a hint-less refusal must schedule nothing", probe.kind)
		}

		if n, _ := client.RetryDueSubscriptions(time.Now().Add(time.Hour)); n != 0 || len(sent) != 0 {
			t.Fatalf("%s: n=%d sent=%d, want nothing re-sent", probe.kind, n, len(sent))
		}

		if len(errs) != 1 || errs[0].Code != "TOO_MANY_REQUESTS" {
			t.Fatalf("%s: reported %v, want TOO_MANY_REQUESTS once", probe.kind, errs)
		}
	}
}

func TestRefusedSubscribeRetriesAreBounded(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)
	attempts := int(golden["maxAttempts"].(float64))

	for _, kind := range []string{"query", "shape"} {
		var (
			sent []map[string]any
			errs []SubscriptionError
		)

		client := openLimited(t, kind, false, &sent, &errs)
		refusal, retry := limitedFrames(golden, kind, false)

		for range attempts {
			feedFrame(t, client, refusal)

			due, ok := client.NextSubscriptionRetryAt()
			if !ok {
				t.Fatalf("%s: a refusal within the bound must schedule a retry", kind)
			}

			if n, err := client.RetryDueSubscriptions(due); err != nil || n != 1 {
				t.Fatalf("%s: n=%d err=%v", kind, n, err)
			}
		}

		if len(sent) != attempts || !reflect.DeepEqual(normalise(t, sent[0]), normalise(t, retry)) {
			t.Fatalf("%s: sent %d frames, want %d copies of the retry", kind, len(sent), attempts)
		}

		feedFrame(t, client, refusal)

		if _, ok := client.NextSubscriptionRetryAt(); ok {
			t.Fatalf("%s: past the bound nothing may be scheduled", kind)
		}

		if n, _ := client.RetryDueSubscriptions(time.Now().Add(time.Hour)); n != 0 || len(sent) != attempts {
			t.Fatalf("%s: past the bound nothing may be sent", kind)
		}

		if len(errs) != attempts+1 {
			t.Fatalf("%s: heard %d errors, want every refusal (%d)", kind, len(errs), attempts+1)
		}
	}
}

func TestRefreshFailureHintsAreNeverBounded(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	var (
		sent []map[string]any
		errs []SubscriptionError
	)

	attempts := int(rateLimitFixture(t)["maxAttempts"].(float64))
	client := openLimited(t, "query", false, &sent, &errs)

	for range attempts + 2 {
		feedFrame(t, client, subscriptionRetryFixture(t)["hintFrame"])

		if _, ok := client.NextSubscriptionRetryAt(); !ok {
			t.Fatal("only a rate-limit refusal is counted")
		}
	}
}

func TestAnswerRestartsTheRefusalCount(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)
	attempts := int(golden["maxAttempts"].(float64))

	for _, entry := range golden["resetFrames"].([]any) {
		reset := entry.(map[string]any)
		kind := reset["kind"].(string)

		var (
			sent []map[string]any
			errs []SubscriptionError
		)

		client := openLimited(t, kind, false, &sent, &errs)
		refusal, _ := limitedFrames(golden, kind, false)

		if kind == "query" {
			// `delta`, `resume` and `settled` only apply to a subscription that holds a base.
			feedFrame(t, client, golden["querySeedFrame"])
		}

		for range attempts {
			feedFrame(t, client, refusal)

			due, _ := client.NextSubscriptionRetryAt()
			_, _ = client.RetryDueSubscriptions(due)
		}

		feedFrame(t, client, reset["frame"])

		sent = nil

		for range attempts {
			feedFrame(t, client, refusal)

			due, ok := client.NextSubscriptionRetryAt()
			if !ok {
				t.Fatalf("%s: the count must start over after %s", kind, reset["name"])
			}

			_, _ = client.RetryDueSubscriptions(due)
		}

		if len(sent) != attempts {
			t.Fatalf("%s after %s: sent %d, want %d", kind, reset["name"], len(sent), attempts)
		}
	}
}

func TestSocketChangeRestartsTheRefusalCount(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)
	attempts := int(golden["maxAttempts"].(float64))

	for _, kind := range []string{"query", "shape"} {
		for _, change := range []string{"detach", "attach"} {
			var (
				sent []map[string]any
				errs []SubscriptionError
			)

			client := openLimited(t, kind, false, &sent, &errs)
			refusal, _ := limitedFrames(golden, kind, false)

			for range attempts {
				feedFrame(t, client, refusal)

				due, _ := client.NextSubscriptionRetryAt()
				_, _ = client.RetryDueSubscriptions(due)
			}

			feedFrame(t, client, refusal)

			if _, ok := client.NextSubscriptionRetryAt(); ok {
				t.Fatalf("%s/%s: the bound is spent", kind, change)
			}

			if change == "detach" {
				client.DetachSocket(0, "")
			}

			client.AttachSocket(recordSubscriptionFrames(&sent), nil)
			feedFrame(t, client, refusal)

			if _, ok := client.NextSubscriptionRetryAt(); !ok {
				t.Fatalf("%s/%s: a new socket owes its retries afresh", kind, change)
			}
		}
	}
}

func TestShapeUnsubscribeAndDetachCancelAPendingRetry(t *testing.T) {
	covers("subscribe_refused_for_rate_is_retried_at_the_hint")

	golden := rateLimitFixture(t)

	var sent []map[string]any

	client := NewClient("https://app.example", nil)
	client.AttachSocket(recordSubscriptionFrames(&sent), nil)

	unsubscribe := client.SubscribeShape("roomMessages", map[string]any{"room": "general"}, func([]any) {}, func(SubscriptionError) {})

	feedFrame(t, client, golden["shapeRefusalFrame"])

	sent = nil

	unsubscribe()

	if _, ok := client.NextSubscriptionRetryAt(); ok {
		t.Fatal("an unsubscribe must cancel the pending retry")
	}

	if n, _ := client.RetryDueSubscriptions(time.Now().Add(time.Hour)); n != 0 {
		t.Fatal("nothing may be re-sent for a shape that was unsubscribed")
	}

	if len(sent) != 1 || sent[0]["type"] != "shape_unsubscribe" {
		t.Fatalf("sent %v, want exactly the shape_unsubscribe", sent)
	}

	client.SubscribeShape("roomMessages", map[string]any{"room": "general"}, func([]any) {}, func(SubscriptionError) {})
	feedFrame(t, client, map[string]any{"id": "shape_2", "type": "error", "error": golden["shapeRefusalFrame"].(map[string]any)["error"]})

	// Without this the detach assertion below would pass for a refusal that never armed a retry.
	if _, ok := client.NextSubscriptionRetryAt(); !ok {
		t.Fatal("the second shape's refusal must arm a retry before the detach")
	}

	client.DetachSocket(0, "")

	if _, ok := client.NextSubscriptionRetryAt(); ok {
		t.Fatal("a detach must cancel the pending retry")
	}
}
