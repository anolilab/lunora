package lunora

// A bearer token names the identity it belongs to: a token is refused unless an
// identity is set first, and an identity is not cleared while a token is set.
// Every write goes through Submit — the path that stamps it — and every flush is
// the caller's own, so nothing here depends on a socket.

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"
)

// mustSet fails the test when a setter refused its value.
func mustSet(t *testing.T, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("set refused: %v", err)
	}
}

func stringPtr(value string) *string { return &value }

// step is one setter call a test makes against a client.
type step func(t *testing.T, client *Client)

func signIn(user string, token string) step {
	return func(t *testing.T, client *Client) {
		t.Helper()

		mustSet(t, client.SetIdentity(stringPtr(user)))
		mustSet(t, client.SetAuthToken(token))
	}
}

func setIdentity(user string) step {
	return func(t *testing.T, client *Client) {
		t.Helper()

		mustSet(t, client.SetIdentity(stringPtr(user)))
	}
}

func setToken(token string) step {
	return func(t *testing.T, client *Client) {
		t.Helper()

		mustSet(t, client.SetAuthToken(token))
	}
}

// tokenClient queues one write made as user (signed out when "") under token
// (none when ""), recording the authorization header of every request and every
// settled event.
func tokenClient(t *testing.T, user string, token string, options OfflineQueueOptions) (*Client, *[]string, *[]MutationSettled) {
	t.Helper()

	headers := &[]string{}
	client := NewClient("https://app.example", func(_ string, sent map[string]string, _ []byte) (int, []byte, error) {
		*headers = append(*headers, sent["authorization"])

		return 200, []byte(`{"result":null}`), nil
	})
	client.SetOfflineQueue(NewOfflineQueue(options))

	if user != "" {
		mustSet(t, client.SetIdentity(stringPtr(user)))
	}

	mustSet(t, client.SetAuthToken(token))

	settled := &[]MutationSettled{}
	client.OnMutationSettled(func(event MutationSettled) { *settled = append(*settled, event) })

	if _, err := client.Submit(SubmitOptions{Args: map[string]any{}, FunctionPath: "messages:send"}); err != nil {
		t.Fatalf("submit: %v", err)
	}

	if client.PendingMutationCount() != 1 {
		t.Fatalf("the write was not queued")
	}

	return client, headers, settled
}

func offlineCode(event MutationSettled) string {
	var offline OfflineError
	if errors.As(event.Err, &offline) {
		return offline.Code
	}

	return ""
}

// A token set with no identity is refused, and so is an identity cleared while a
// token is set: the token names the user it belongs to.
func TestATokenWithoutAnIdentityIsRefused(t *testing.T) {
	covers("offline_token_without_identity_is_refused")

	refused, _ := fixtureScenario(t, "offlineQueue", "tokenWithoutSubject")["refusedToken"].(string)

	client := NewClient("https://app.example", nil)

	if err := client.SetAuthToken(refused); err == nil {
		t.Fatal("a token set with no identity was accepted")
	}

	if got := client.AuthToken(); got != "" {
		t.Fatalf("the refused token was set: %q", got)
	}

	user := "user-a"
	mustSet(t, client.SetIdentity(&user))
	mustSet(t, client.SetAuthToken(refused))

	if err := client.SetIdentity(nil); err == nil {
		t.Fatal("an identity was cleared while a token was set")
	}

	if got := client.Identity(); got == nil || *got != user {
		t.Fatalf("the refused clear changed the identity: %v", got)
	}

	if got := client.AuthToken(); got != refused {
		t.Fatalf("the refused clear changed the token: %q", got)
	}
}

// An account switch: a write queued as the first user is rejected, never sent
// with the second user's token. Identity first, then the token, as the rule asks.
func TestAnAccountSwitchRejectsThePreviousUsersWrite(t *testing.T) {
	covers("offline_token_without_identity_is_refused")

	scenario := fixtureScenario(t, "offlineQueue", "tokenWithoutSubject")
	accountSwitch, _ := scenario["accountSwitch"].(map[string]any)
	queuedUnder, _ := accountSwitch["queuedUnder"].(string)
	queuedToken, _ := accountSwitch["queuedToken"].(string)
	flushedUnder, _ := accountSwitch["flushedUnder"].(string)
	flushedToken, _ := accountSwitch["flushedToken"].(string)
	code, _ := fixtureScenario(t, "offlineQueue", "identityGate")["code"].(string)

	client, headers, settled := tokenClient(t, queuedUnder, queuedToken, OfflineQueueOptions{QueueBeforeFirstConnect: true})
	mustSet(t, client.SetIdentity(stringPtr(flushedUnder)))
	mustSet(t, client.SetAuthToken(flushedToken))

	report := client.FlushOfflineQueue("")

	if len(*headers) != 0 {
		t.Fatalf("user A's write was sent with user B's bearer: %v", *headers)
	}

	if len(*settled) != 1 || offlineCode((*settled)[0]) != code || !reflect.DeepEqual(report.Rejected, []string{(*settled)[0].MutationID}) {
		t.Fatalf("want one %s rejection, got %+v (report %+v)", code, *settled, report)
	}

	if client.PendingMutationCount() != 0 {
		t.Fatalf("the rejected write is still queued")
	}

	// Flushed as the identity it was queued under, the same write replays with its token.
	client, headers, settled = tokenClient(t, queuedUnder, queuedToken, OfflineQueueOptions{QueueBeforeFirstConnect: true})

	report = client.FlushOfflineQueue("")

	if !reflect.DeepEqual(*headers, []string{"Bearer " + queuedToken}) || len(report.Committed) != 1 || len(*settled) != 1 || (*settled)[0].Status != MutationCommitted {
		t.Fatalf("same user: headers %v, report %+v, settled %+v", *headers, report, *settled)
	}
}

func TestAWriteReplaysUnderTheTokenItWasQueuedWith(t *testing.T) {
	client, headers, settled := tokenClient(t, "user-a", "token-a", OfflineQueueOptions{QueueBeforeFirstConnect: true})

	report := client.FlushOfflineQueue("")

	if !reflect.DeepEqual(*headers, []string{"Bearer token-a"}) || len(report.Committed) != 1 || len(*settled) != 1 || (*settled)[0].Status != MutationCommitted {
		t.Fatalf("headers %v, report %+v, settled %+v", *headers, report, *settled)
	}
}

func TestAWriteQueuedWithNoTokenReplaysWithNone(t *testing.T) {
	client, headers, _ := tokenClient(t, "", "", OfflineQueueOptions{QueueBeforeFirstConnect: true})

	report := client.FlushOfflineQueue("")

	if !reflect.DeepEqual(*headers, []string{""}) || len(report.Committed) != 1 {
		t.Fatalf("headers %v, report %+v", *headers, report)
	}
}

// Nobody is signed in, so whose write it is cannot be told: held, neither sent
// nor dropped, as the reference's "unknown" verdict holds it.
func TestAWriteQueuedUnderATokenIsHeldWhileNobodyIsSignedIn(t *testing.T) {
	store := &memoryStore{}
	client, headers, settled := tokenClient(t, "user-a", "token-a", OfflineQueueOptions{Persistence: store, QueueBeforeFirstConnect: true})

	// Signed out: the token goes first, since the identity cannot be cleared under it.
	mustSet(t, client.SetAuthToken(""))
	mustSet(t, client.SetIdentity(nil))

	report := client.FlushOfflineQueue("")

	if len(*headers) != 0 || len(*settled) != 0 || len(report.Rejected) != 0 || len(report.Committed) != 0 {
		t.Fatalf("a held write was settled or sent: headers %v, settled %+v, report %+v", *headers, *settled, report)
	}

	if client.PendingMutationCount() != 1 || len(store.records) != 1 || len(store.removed) != 0 {
		t.Fatalf("the held write must stay queued and persisted: pending %d, records %v", client.PendingMutationCount(), store.records)
	}

	mustSet(t, client.SetIdentity(stringPtr("user-a")))
	mustSet(t, client.SetAuthToken("token-a"))
	client.FlushOfflineQueue("")

	if !reflect.DeepEqual(*headers, []string{"Bearer token-a"}) {
		t.Fatalf("headers after sign-in: %v", *headers)
	}
}

// The gate judged the pass against token-a, so every request in that pass —
// each batch chunk and each half of a 413 split — carries token-a.
func TestATokenSwitchedMidFlushDoesNotCarryTheRestOfIt(t *testing.T) {
	var client *Client

	type sent struct {
		bearer string
		calls  int
	}

	var posts []sent

	split := true

	client = NewClient("https://app.example", func(_ string, headers map[string]string, body []byte) (int, []byte, error) {
		var parsed map[string]any
		_ = json.Unmarshal(body, &parsed)
		calls, _ := parsed["calls"].([]any)
		posts = append(posts, sent{headers["authorization"], len(calls)})

		// A refresh under the same identity, mid-flush.
		if err := client.SetAuthToken("token-b"); err != nil {
			t.Error(err)
		}

		// The first request is refused for size, so the first chunk splits.
		if split {
			split = false

			return 413, []byte(`{"error":{"code":"PAYLOAD_TOO_LARGE","message":"too big"}}`), nil
		}

		slots := make([]string, 0, len(calls))
		for index := range calls {
			slots = append(slots, fmt.Sprintf(`{"id":%d,"body":{"commitCursor":1,"result":null}}`, index))
		}

		return 200, []byte(`{"results":[` + strings.Join(slots, ",") + `]}`), nil
	})
	client.SetOfflineQueue(NewOfflineQueue(OfflineQueueOptions{MaxItems: MaxBatchEntries + 1, QueueBeforeFirstConnect: true}))
	mustSet(t, client.SetIdentity(stringPtr("user-a")))
	mustSet(t, client.SetAuthToken("token-a"))

	for range MaxBatchEntries + 1 {
		if _, err := client.Submit(SubmitOptions{Args: map[string]any{}, FunctionPath: "messages:send"}); err != nil {
			t.Fatalf("submit: %v", err)
		}
	}

	report := client.FlushOfflineQueue("")

	half := MaxBatchEntries / 2
	want := []sent{{"Bearer token-a", MaxBatchEntries}, {"Bearer token-a", half}, {"Bearer token-a", MaxBatchEntries - half}, {"Bearer token-a", 1}}

	if !reflect.DeepEqual(posts, want) || len(report.Committed) != MaxBatchEntries+1 {
		t.Fatalf("posts %v, want %v (committed %d)", posts, want, len(report.Committed))
	}
}

// Only a change of identity FROM a set one evicts the previous session. A token
// change under the same identity is a refresh, and a first sign-in has no session
// to evict.
func TestAnIdentityChangeEvictsThePreviousSession(t *testing.T) {
	block, _ := loadFixture(t, "ws-frames.json")["identityChange"].(map[string]any)
	sequence, _ := shapeFixture(t)["pokeSequence"].([]any)

	transitions := []struct {
		name   string
		before []step
		change []step
		evicts bool
	}{
		{"a new user evicts", []step{signIn("user-a", "token-a")}, []step{setIdentity("user-b"), setToken("token-b")}, true},
		{"a token refresh under the same user does not", []step{signIn("user-a", "token-a")}, []step{setToken("token-b")}, false},
		{"the same user asserted again does not", []step{signIn("user-a", "token-a")}, []step{setIdentity("user-a")}, false},
		{"the first sign-in does not", nil, []step{signIn("user-a", "token-a")}, false},
	}

	for _, transition := range transitions {
		t.Run(transition.name, func(t *testing.T) {
			client := NewClient("https://app.example", nil)

			for _, do := range transition.before {
				do(t, client)
			}

			client.AttachSocket(func(map[string]any) error { return nil }, nil)
			client.Subscribe("messages:list", map[string]any{}, func(any) {}, nil, "")
			client.SubscribeShape("roomMessages", map[string]any{"room": "general"}, func([]any) {}, nil)
			deliverAll(t, client, []any{block["queryFrame"]})
			deliverAll(t, client, sequence)

			for _, do := range transition.change {
				do(t, client)
			}

			resent := resendFrames(t, client)
			query, _ := resent[0]["query"].(map[string]any)

			client.mu.Lock()
			rowCount := len(client.shapes["shape_1"].rows)
			client.mu.Unlock()

			_, hasSeq := query["sinceSeq"]
			_, hasCheckpoint := resent[1]["sinceCheckpoint"]

			if hasSeq == transition.evicts || hasCheckpoint == transition.evicts || (rowCount == 0) != transition.evicts {
				t.Fatalf("evicts=%v but sinceSeq present %v, sinceCheckpoint present %v, rows %d", transition.evicts, hasSeq, hasCheckpoint, rowCount)
			}
		})
	}
}

// A stamp this build does not know (an earlier build's token digest, say) names no
// identity: it matches nothing, so it is a mismatch when someone is signed in and
// held when nobody is.
func TestReplayVerdicts(t *testing.T) {
	unrecognised := Identity{Present: true, Unrecognised: `{"tokenDigest":"7:lbbjyc:1ujs3qs"}`}

	cases := []struct {
		stamped, current Identity
		verdict          ReplayVerdict
	}{
		{IdentityOf("user-a"), IdentityOf("user-a"), ReplayMatch},
		{IdentityOf("user-a"), IdentityOf("user-b"), ReplayMismatch},
		{IdentityOf("user-a"), SignedOut(), ReplayUnknown},
		{SignedOut(), SignedOut(), ReplayMatch},
		{SignedOut(), IdentityOf("user-a"), ReplayMismatch},
		{AbsentIdentity(), IdentityOf("user-a"), ReplayMatch},
		{AbsentIdentity(), SignedOut(), ReplayMatch},
		{unrecognised, IdentityOf("user-a"), ReplayMismatch},
		{unrecognised, SignedOut(), ReplayUnknown},
	}

	for index, spec := range cases {
		if got := ReplayIdentityVerdict(spec.stamped, spec.current); got != spec.verdict {
			t.Fatalf("case %d: %s, want %s", index, got, spec.verdict)
		}
	}
}

// A stamp this build does not know is restored as it was written, and written back
// unchanged, so the build that wrote it can still read it.
func TestAnUnrecognisedStampIsWrittenBackAsItWas(t *testing.T) {
	stored := map[string]any{"tokenDigest": "7:lbbjyc:1ujs3qs"}
	store := &memoryStore{records: []map[string]any{
		{"args": map[string]any{}, "functionPath": "messages:send", "id": "m1", "identity": stored},
	}}

	queue := NewOfflineQueue(OfflineQueueOptions{Persistence: store})

	if _, _, err := queue.Hydrate(); err != nil {
		t.Fatalf("hydrate: %v", err)
	}

	items := queue.Items()
	if len(items) != 1 {
		t.Fatalf("restored %d writes, want 1", len(items))
	}

	record, err := items[0].Record("")
	if err != nil {
		t.Fatalf("record: %v", err)
	}

	if got, want := canonical(t, record["identity"]), canonical(t, stored); got != want {
		t.Fatalf("written back %s, want %s", got, want)
	}
}
