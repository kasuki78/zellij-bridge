# Codex Claude Relay Design

## Goal

Add a first-class relay workflow on top of `zellij-bridge` that allows a Codex pane and a Claude pane to exchange messages automatically in a round-based loop.

The first version is intentionally narrow. It uses explicit output markers, a fixed turn model, and explicit stop conditions so the behavior is predictable and debuggable.

## Why This Exists

`zellij-bridge` already provides the terminal-control primitives needed for agent collaboration:

- resolving panes safely
- reading pane output
- writing text or Enter into a pane
- waiting for output

What it does not provide yet is orchestration. The relay feature adds that missing layer so two existing agent panes can participate in an automated back-and-forth workflow without requiring ad-hoc shell scripts.

## Scope

### In Scope

- Add a `relay` command to the CLI
- Support two existing panes: one Codex pane and one Claude pane
- Use explicit message markers:
  - `TO_CLAUDE:`
  - `TO_CODEX:`
- Support explicit stop marker:
  - `END_CONVO`
- Support maximum round limit as a dead-loop guard
- Track already-forwarded messages so the same output is not relayed twice
- Enforce round-based forwarding so only the expected speaker can trigger the next transfer
- Support a manual handoff mode where the panes already exist before relay starts

### Out of Scope For V1

- Supervisor mode with semantic interpretation of both agents' output
- Unstructured forwarding based on arbitrary new output
- Multi-agent support beyond one Codex pane and one Claude pane
- Full automatic pane startup in the first implementation slice
- Persisted conversation transcripts or replay files
- Complex recovery after pane crashes or process restarts

## User-Facing Behavior

### Primary Command

The CLI will expose a new command:

```bash
zellij-bridge relay \
  --codex-pane <pane-target> \
  --claude-pane <pane-target> \
  --max-rounds <n> \
  --poll-interval-ms <n>
```

The first implementation will assume both panes already exist.

### Relay Protocol

The relay process only reacts to explicit markers in pane output.

When the Codex pane wants to send a message to Claude, its output must contain:

```text
TO_CLAUDE: <message body>
```

When the Claude pane wants to send a message to Codex, its output must contain:

```text
TO_CODEX: <message body>
```

Either side may terminate the session by outputting:

```text
END_CONVO
```

The relay command will treat marker detection as protocol traffic, not as free-form output scraping.

### Forwarded Message Shape

When a message is forwarded, the receiving pane gets a stable wrapper so it can tell where the message came from.

Codex to Claude:

```text
[From Codex]
<message body>
```

Claude to Codex:

```text
[From Claude]
<message body>
```

The forwarded message will be sent with `send-line` so the receiver gets both the body and an Enter keypress.

### Turn Model

The relay loop is round-based.

- At any moment, only one side is considered the active speaker
- Only a valid marker from the active speaker can trigger a transfer
- After forwarding a message, the active speaker flips to the other side

This avoids a noisy pane accidentally triggering repeated transfers and reduces the chance of both sides speaking over each other.

### Stop Conditions

The relay loop stops when either of these happens:

- either pane emits `END_CONVO`
- the configured `--max-rounds` limit is reached

The round limit is mandatory even when the explicit stop marker exists. It is the hard safety guard against infinite loops.

## Internal Design

### `lib/zellij-bridge/protocol.js`

Responsibility:

- parse raw pane output for relay protocol markers
- extract the newest relayable message for a given speaker
- detect explicit stop markers

Expected behaviors:

- recognize `TO_CLAUDE:` and `TO_CODEX:`
- return structured results like speaker, target, body, and a stable dedupe key
- ignore output that does not contain a valid marker
- detect `END_CONVO` even when no relay message is present

This file should remain pure and testable without invoking Zellij.

### `lib/zellij-bridge/relay.js`

Responsibility:

- coordinate the round loop
- read pane output repeatedly
- invoke protocol parsing
- dedupe previously forwarded protocol messages
- forward valid messages to the target pane
- stop on `END_CONVO` or max rounds

Expected behaviors:

- operate on top of the existing bridge methods rather than bypassing them
- keep in-memory state for:
  - current active speaker
  - number of completed relay rounds
  - seen protocol messages
- return a structured result suitable for both human-readable and JSON output

The relay loop should not depend on Zellij-specific subprocess details directly. It should consume bridge-like methods so tests can stub the behavior cleanly.

### `lib/zellij-bridge/cli.js`

Responsibility:

- parse `relay` command arguments
- validate required flags
- pass relay options into the new relay orchestration layer
- emit stable human-readable or JSON output

Expected arguments:

- `--codex-pane <pane-target>` required
- `--claude-pane <pane-target>` required
- `--max-rounds <n>` optional, positive integer, defaulted
- `--poll-interval-ms <n>` optional, non-negative integer, defaulted

The existing CLI conventions should be preserved:

- stable error messages
- `--json` support
- optional `--session`

## Error Handling

The relay flow should fail clearly for these cases:

- missing `--codex-pane` or `--claude-pane`
- invalid numeric flags
- pane target resolution errors
- ambiguous pane names
- expired read guard if the relay implementation uses existing send path incorrectly
- max-round termination without explicit `END_CONVO`

The max-round case is not a crash. It is a controlled stop and should produce a stable completion result indicating that the loop ended because the round limit was reached.

## Defaults

Initial defaults for the relay command:

- `maxRounds = 6`
- `pollIntervalMs = 500`
- initial active speaker = Codex

Starting with Codex is deliberate. The intended use case is to give Codex an initial task, then let relay carry the turn-based exchange from there.

## Testing Strategy

The implementation must be test-driven.

### Protocol Tests

- parse Codex outbound marker
- parse Claude outbound marker
- ignore text without protocol markers
- detect `END_CONVO`
- avoid returning stale messages when multiple outputs are present

### Relay Tests

- forward Codex message to Claude
- forward Claude message to Codex
- do not forward the same protocol message twice
- stop when `END_CONVO` appears
- stop when max rounds is reached
- enforce active-speaker turn switching

### CLI Tests

- parse `relay` arguments correctly
- reject missing required pane flags
- reject invalid numeric values
- expose stable JSON output for relay completion

## Acceptance Criteria

The first version is complete when all of the following are true:

1. A user can run `zellij-bridge relay` against two existing panes.
2. A `TO_CLAUDE:` message in the Codex pane is forwarded once to the Claude pane.
3. A `TO_CODEX:` message in the Claude pane is forwarded once to the Codex pane.
4. The same protocol message is never forwarded repeatedly on subsequent polls.
5. `END_CONVO` from either side stops the loop.
6. Missing `END_CONVO` cannot cause an infinite loop because max rounds always stops the process.
7. The relay feature is covered by focused unit tests and the existing test suite remains green.

## Follow-On Work

The next increment after this design is automatic startup support, likely via either:

- a second command such as `relay-start`, or
- an extension of `relay` with startup flags

That follow-on work is intentionally deferred until manual-pane relay is proven stable.
