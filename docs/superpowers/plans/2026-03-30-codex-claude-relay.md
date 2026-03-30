# Codex Claude Relay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `zellij-bridge relay` command that runs a turn-based Codex/Claude pane relay using explicit `TO_CLAUDE:` and `TO_CODEX:` markers plus `END_CONVO` and max-round stop conditions.

**Architecture:** Add a pure protocol parser in `lib/zellij-bridge/protocol.js`, a bridge-driven relay loop in `lib/zellij-bridge/relay.js`, and connect the new command through the existing CLI parser and output paths in `lib/zellij-bridge/cli.js`. Keep all behavior test-driven and verify both focused tests and the full suite before finishing.

**Tech Stack:** Node.js CommonJS, built-in `node:test`, existing `zellij-bridge` CLI architecture.

---

### Task 1: Add Relay Protocol Parser

**Files:**
- Create: `lib/zellij-bridge/protocol.js`
- Create: `test/zellij-bridge/protocol.test.js`

- [ ] **Step 1: Write the failing protocol tests**

```js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  parseRelayOutput,
  RELAY_TARGETS,
} = require('../../lib/zellij-bridge/protocol');

test('parseRelayOutput extracts Codex to Claude relay messages', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: 'status\nTO_CLAUDE: please summarize the last response\n',
  });

  assert.deepEqual(result, {
    stop: false,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'please summarize the last response',
      dedupeKey: 'codex:TO_CLAUDE: please summarize the last response',
    },
  });
});

test('parseRelayOutput extracts Claude to Codex relay messages', () => {
  const result = parseRelayOutput({
    speaker: 'claude',
    output: 'TO_CODEX: ask the user for the repo path\n',
  });

  assert.deepEqual(result, {
    stop: false,
    message: {
      speaker: 'claude',
      target: RELAY_TARGETS.codex,
      body: 'ask the user for the repo path',
      dedupeKey: 'claude:TO_CODEX: ask the user for the repo path',
    },
  });
});

test('parseRelayOutput ignores output without relay markers', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: 'thinking...\nno explicit relay message here\n',
  });

  assert.deepEqual(result, { stop: false, message: null });
});

test('parseRelayOutput detects END_CONVO without a message', () => {
  const result = parseRelayOutput({
    speaker: 'claude',
    output: 'done\nEND_CONVO\n',
  });

  assert.deepEqual(result, { stop: true, message: null });
});

test('parseRelayOutput returns the newest relay marker in the output', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: [
      'TO_CLAUDE: old request',
      'intermediate text',
      'TO_CLAUDE: newest request',
    ].join('\n'),
  });

  assert.deepEqual(result, {
    stop: false,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'newest request',
      dedupeKey: 'codex:TO_CLAUDE: newest request',
    },
  });
});
```

- [ ] **Step 2: Run the focused protocol test to verify it fails**

Run:

```bash
node --test test/zellij-bridge/protocol.test.js
```

Expected: FAIL with module-not-found or missing-export errors because `lib/zellij-bridge/protocol.js` does not exist yet.

- [ ] **Step 3: Write the minimal protocol implementation**

```js
const RELAY_TARGETS = {
  codex: 'codex',
  claude: 'claude',
};

const MARKERS = {
  codex: 'TO_CLAUDE:',
  claude: 'TO_CODEX:',
};

function parseRelayOutput({ speaker, output }) {
  const normalized = String(output ?? '');
  const lines = normalized.split(/\r?\n/);
  const marker = MARKERS[speaker];

  if (!marker) {
    throw new Error(`unknown relay speaker: ${speaker}`);
  }

  if (lines.some((line) => line.trim() === 'END_CONVO')) {
    return { stop: true, message: null };
  }

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line.startsWith(marker)) {
      continue;
    }

    const body = line.slice(marker.length).trim();
    if (!body) {
      continue;
    }

    return {
      stop: false,
      message: {
        speaker,
        target: speaker === 'codex' ? RELAY_TARGETS.claude : RELAY_TARGETS.codex,
        body,
        dedupeKey: `${speaker}:${line}`,
      },
    };
  }

  return { stop: false, message: null };
}

module.exports = {
  MARKERS,
  RELAY_TARGETS,
  parseRelayOutput,
};
```

- [ ] **Step 4: Run the focused protocol test to verify it passes**

Run:

```bash
node --test test/zellij-bridge/protocol.test.js
```

Expected: PASS with all protocol tests green.

- [ ] **Step 5: Commit the protocol parser**

```bash
git add lib/zellij-bridge/protocol.js test/zellij-bridge/protocol.test.js
git commit -m "feat: add relay protocol parser"
```

### Task 2: Add Relay Orchestration Loop

**Files:**
- Create: `lib/zellij-bridge/relay.js`
- Create: `test/zellij-bridge/relay.test.js`

- [ ] **Step 1: Write the failing relay orchestration tests**

```js
const test = require('node:test');
const assert = require('node:assert/strict');

const { createRelay } = require('../../lib/zellij-bridge/relay');

test('relay forwards Codex messages to Claude and flips the turn', async () => {
  const reads = {
    codex: ['TO_CLAUDE: summarize the failing test'],
    claude: [''],
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => reads[speaker].shift() ?? '',
    sendToPane: async (speaker, text) => sent.push({ speaker, text }),
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 1,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nsummarize the failing test' },
  ]);
  assert.equal(result.stopReason, 'max-rounds');
  assert.equal(result.rounds, 1);
  assert.equal(result.activeSpeaker, 'claude');
});

test('relay forwards Claude messages back to Codex', async () => {
  const reads = {
    codex: ['TO_CLAUDE: ask Claude for edge cases', ''],
    claude: ['', 'TO_CODEX: add a timeout test'],
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => reads[speaker].shift() ?? '',
    sendToPane: async (speaker, text) => sent.push({ speaker, text }),
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 2,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nask Claude for edge cases' },
    { speaker: 'codex', text: '[From Claude]\nadd a timeout test' },
  ]);
  assert.equal(result.rounds, 2);
});

test('relay does not forward the same protocol message twice', async () => {
  const sent = [];
  const relay = createRelay({
    readPane: async () => 'TO_CLAUDE: duplicate message',
    sendToPane: async (speaker, text) => sent.push({ speaker, text }),
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 2,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nduplicate message' },
  ]);
  assert.equal(result.stopReason, 'max-rounds');
});

test('relay stops immediately when END_CONVO appears', async () => {
  const relay = createRelay({
    readPane: async () => 'END_CONVO',
    sendToPane: async () => {
      throw new Error('should not send when END_CONVO is present');
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 4,
    pollIntervalMs: 0,
  });

  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 0);
});
```

- [ ] **Step 2: Run the focused relay test to verify it fails**

Run:

```bash
node --test test/zellij-bridge/relay.test.js
```

Expected: FAIL because `lib/zellij-bridge/relay.js` does not exist yet.

- [ ] **Step 3: Write the minimal relay implementation**

```js
const { parseRelayOutput } = require('./protocol');

function createRelay(options = {}) {
  const readPane = options.readPane;
  const sendToPane = options.sendToPane;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  if (typeof readPane !== 'function') {
    throw new Error('createRelay requires readPane');
  }
  if (typeof sendToPane !== 'function') {
    throw new Error('createRelay requires sendToPane');
  }

  return {
    async run({ codexPane, claudePane, maxRounds, pollIntervalMs }) {
      const paneBySpeaker = {
        codex: codexPane,
        claude: claudePane,
      };
      const seen = new Set();
      let activeSpeaker = 'codex';
      let rounds = 0;

      while (rounds < maxRounds) {
        const paneTarget = paneBySpeaker[activeSpeaker];
        const output = await readPane(activeSpeaker, paneTarget);
        const parsed = parseRelayOutput({ speaker: activeSpeaker, output });

        if (parsed.stop) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
          };
        }

        if (!parsed.message || seen.has(parsed.message.dedupeKey)) {
          await sleep(pollIntervalMs);
          continue;
        }

        seen.add(parsed.message.dedupeKey);
        const targetSpeaker = parsed.message.target;
        const senderLabel = activeSpeaker === 'codex' ? 'Codex' : 'Claude';

        await sendToPane(
          targetSpeaker,
          `[From ${senderLabel}]\n${parsed.message.body}`,
          paneBySpeaker[targetSpeaker]
        );

        rounds += 1;
        activeSpeaker = targetSpeaker;
      }

      return {
        stopReason: 'max-rounds',
        rounds,
        activeSpeaker,
      };
    },
  };
}

module.exports = {
  createRelay,
};
```

- [ ] **Step 4: Run the focused relay test to verify it passes**

Run:

```bash
node --test test/zellij-bridge/relay.test.js
```

Expected: PASS with all relay orchestration tests green.

- [ ] **Step 5: Commit the relay loop**

```bash
git add lib/zellij-bridge/relay.js test/zellij-bridge/relay.test.js
git commit -m "feat: add relay orchestration loop"
```

### Task 3: Add CLI Relay Command And Bridge Integration

**Files:**
- Modify: `lib/zellij-bridge/cli.js`
- Modify: `test/zellij-bridge/cli.test.js`
- Modify: `README.md`

- [ ] **Step 1: Write the failing CLI relay tests**

Append tests to `test/zellij-bridge/cli.test.js`:

```js
test('parseArgv parses relay command arguments', () => {
  const { parseArgv } = require('../../lib/zellij-bridge/cli');

  assert.deepEqual(
    parseArgv([
      'relay',
      '--codex-pane',
      'codex',
      '--claude-pane',
      'claude',
      '--max-rounds',
      '8',
      '--poll-interval-ms',
      '250',
    ]),
    {
      command: 'relay',
      args: {
        codexPane: 'codex',
        claudePane: 'claude',
        maxRounds: 8,
        pollIntervalMs: 250,
      },
      options: {
        json: false,
        session: null,
      },
    }
  );
});

test('parseArgv rejects relay without both pane flags', () => {
  const { parseArgv } = require('../../lib/zellij-bridge/cli');

  assert.throws(
    () => parseArgv(['relay', '--codex-pane', 'codex']),
    /relay requires --claude-pane <pane-target>/
  );
});

test('runCli emits stable json for relay completion', async () => {
  const { runCli } = require('../../lib/zellij-bridge/cli');
  const lines = [];

  await runCli(
    ['--json', 'relay', '--codex-pane', 'codex', '--claude-pane', 'claude'],
    {
      stdout: { write: (line) => lines.push(line) },
      createBridge: () => ({
        relay: async () => ({
          stopReason: 'max-rounds',
          rounds: 2,
          activeSpeaker: 'codex',
        }),
      }),
    }
  );

  assert.equal(lines.length, 1);
  assert.deepEqual(JSON.parse(lines[0]), {
    ok: true,
    command: 'relay',
    result: {
      stopReason: 'max-rounds',
      rounds: 2,
      activeSpeaker: 'codex',
    },
  });
});
```

- [ ] **Step 2: Run the focused CLI test to verify it fails**

Run:

```bash
node --test test/zellij-bridge/cli.test.js
```

Expected: FAIL because the `relay` command is not parsed or executed yet.

- [ ] **Step 3: Implement bridge-level relay integration in `lib/zellij-bridge/cli.js`**

Add these imports near the top:

```js
const { createRelay } = require('./relay');
```

Add these defaults inside `createBridge(options = {})`:

```js
  const relayMaxRounds = options.relayMaxRounds ?? 6;
  const relayPollIntervalMs = options.relayPollIntervalMs ?? 500;
```

Add this bridge method in the returned object:

```js
    async relay({ codexPane, claudePane, maxRounds, pollIntervalMs }) {
      const relay = createRelay({
        readPane: async (speaker, target) => {
          const paneTarget = speaker === 'codex' ? codexPane : claudePane;
          return await this.read(paneTarget ?? target);
        },
        sendToPane: async (speaker, text, target) => {
          const paneTarget = speaker === 'codex' ? codexPane : claudePane;
          await this.sendLine(paneTarget ?? target, text);
        },
        sleep,
      });

      return await relay.run({
        codexPane,
        claudePane,
        maxRounds: maxRounds ?? relayMaxRounds,
        pollIntervalMs: pollIntervalMs ?? relayPollIntervalMs,
      });
    },
```

Then refactor the returned object to a named constant so `relay` can safely call sibling methods:

```js
  const bridge = {
    // existing methods
  };

  return bridge;
```

- [ ] **Step 4: Implement CLI `relay` argument parsing**

Add this branch inside `parseArgv(argv)`:

```js
  if (command === 'relay') {
    let codexPane = null;
    let claudePane = null;
    let maxRounds = null;
    let pollIntervalMs = null;
    let relayIndex = 0;

    while (relayIndex < rest.length) {
      const flag = rest[relayIndex];

      if (flag === '--codex-pane') {
        if (!rest[relayIndex + 1]) {
          throw new Error('relay requires --codex-pane <pane-target>');
        }
        codexPane = rest[relayIndex + 1];
        relayIndex += 2;
        continue;
      }

      if (flag === '--claude-pane') {
        if (!rest[relayIndex + 1]) {
          throw new Error('relay requires --claude-pane <pane-target>');
        }
        claudePane = rest[relayIndex + 1];
        relayIndex += 2;
        continue;
      }

      if (flag === '--max-rounds') {
        if (!rest[relayIndex + 1]) {
          throw new Error('relay requires --max-rounds <n>');
        }
        maxRounds = parsePositiveInteger(rest[relayIndex + 1], '--max-rounds');
        relayIndex += 2;
        continue;
      }

      if (flag === '--poll-interval-ms') {
        if (!rest[relayIndex + 1]) {
          throw new Error('relay requires --poll-interval-ms <n>');
        }
        pollIntervalMs = parseNonNegativeInteger(rest[relayIndex + 1], '--poll-interval-ms');
        relayIndex += 2;
        continue;
      }

      throw new Error(`unknown relay flag: ${flag}`);
    }

    if (!codexPane) {
      throw new Error('relay requires --codex-pane <pane-target>');
    }
    if (!claudePane) {
      throw new Error('relay requires --claude-pane <pane-target>');
    }

    return {
      command: 'relay',
      args: { codexPane, claudePane, maxRounds, pollIntervalMs },
      options,
    };
  }
```

- [ ] **Step 5: Implement CLI execution and output handling**

Add relay support to `runCli(...)`:

```js
    if (parsed.command === 'relay') {
      const result = await bridge.relay(parsed.args);
      writeSuccess({
        command: 'relay',
        result,
      });
      return;
    }
```

Use the existing success-output path so human-readable and JSON modes stay consistent with the rest of the CLI.

- [ ] **Step 6: Update the README usage section**

Add this command entry under the command list:

```md
- `relay` to run a turn-based relay loop between Codex and Claude panes using explicit protocol markers
```

Add this usage block under `Commands`:

```bash
zellij-bridge relay --codex-pane <pane-target> --claude-pane <pane-target>
```

Add this protocol example after the command list:

```md
Relay protocol markers:

- `TO_CLAUDE: <message>`
- `TO_CODEX: <message>`
- `END_CONVO`
```

- [ ] **Step 7: Run focused CLI tests to verify the new command passes**

Run:

```bash
node --test test/zellij-bridge/cli.test.js
```

Expected: PASS with the relay parsing and relay JSON tests green.

- [ ] **Step 8: Run the full suite**

Run:

```bash
npm test
```

Expected: PASS with all existing tests plus the new protocol and relay coverage green.

- [ ] **Step 9: Commit the CLI relay command**

```bash
git add lib/zellij-bridge/cli.js test/zellij-bridge/cli.test.js README.md
git commit -m "feat: add relay command"
```

### Task 4: Final Verification And Publish

**Files:**
- Modify: `bin/zellij-bridge` if required by export changes only
- Verify: `lib/zellij-bridge/protocol.js`
- Verify: `lib/zellij-bridge/relay.js`
- Verify: `lib/zellij-bridge/cli.js`
- Verify: `README.md`

- [ ] **Step 1: Verify the working tree only contains relay-related changes**

Run:

```bash
git status --short
git diff -- lib/zellij-bridge/protocol.js lib/zellij-bridge/relay.js lib/zellij-bridge/cli.js test/zellij-bridge/protocol.test.js test/zellij-bridge/relay.test.js test/zellij-bridge/cli.test.js README.md
```

Expected: only relay protocol, relay loop, CLI wiring, tests, and README changes appear.

- [ ] **Step 2: Re-run the complete verification before pushing**

Run:

```bash
npm test
```

Expected: PASS with zero failing tests.

- [ ] **Step 3: Push the relay feature to GitHub**

```bash
git push
```

Expected: remote branch updates successfully.
