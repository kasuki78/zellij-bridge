const test = require('node:test');
const assert = require('node:assert/strict');

const { createRelay } = require('../../lib/zellij-bridge/relay');

function seen(speaker, target, body, dedupeKey, occurrence) {
  return { speaker, target, body, dedupeKey, occurrence };
}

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
  assert.deepEqual(result.seenMessages, [
    seen(
      'codex',
      'claude',
      'summarize the failing test',
      'codex:TO_CLAUDE: summarize the failing test',
      1
    ),
  ]);
});

test('relay stops before sending when the inactive side has a fresh END_CONVO', async () => {
  const state = {
    codex: 'TO_CLAUDE: do not send this',
    claude: 'END_CONVO',
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 1,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, []);
  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 0);
  assert.equal(result.activeSpeaker, 'codex');
  assert.deepEqual(result.seenMessages, []);
});

test('relay keeps a stale END_CONVO from killing the next active turn after handoff', async () => {
  const state = {
    codex: 'TO_CLAUDE: summarize the failing test',
    claude: 'END_CONVO\nTO_CODEX: add a timeout test',
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 2,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nsummarize the failing test' },
    { speaker: 'codex', text: '[From Claude]\nadd a timeout test' },
  ]);
  assert.equal(result.stopReason, 'max-rounds');
  assert.equal(result.rounds, 2);
  assert.equal(result.activeSpeaker, 'codex');
  assert.deepEqual(result.seenMessages, [
    seen(
      'codex',
      'claude',
      'summarize the failing test',
      'codex:TO_CLAUDE: summarize the failing test',
      1
    ),
    seen('claude', 'codex', 'add a timeout test', 'claude:TO_CODEX: add a timeout test', 1),
  ]);
});

test('relay stops when a newer END_CONVO occurrence appears beyond the watermark', async () => {
  const state = {
    codex: 'TO_CLAUDE: summarize the failing test',
    claude: 'END_CONVO\nTO_CODEX: add a timeout test',
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
      if (speaker === 'codex' && sent.length === 2) {
        state.claude = 'END_CONVO\nTO_CODEX: add a timeout test\nEND_CONVO';
      }
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 4,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nsummarize the failing test' },
    { speaker: 'codex', text: '[From Claude]\nadd a timeout test' },
  ]);
  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 2);
  assert.equal(result.activeSpeaker, 'codex');
  assert.deepEqual(result.seenMessages, [
    seen(
      'codex',
      'claude',
      'summarize the failing test',
      'codex:TO_CLAUDE: summarize the failing test',
      1
    ),
    seen('claude', 'codex', 'add a timeout test', 'claude:TO_CODEX: add a timeout test', 1),
  ]);
});

test('relay keeps dedupe stable when surrounding text shifts but the same occurrence remains latest', async () => {
  const state = {
    codex: 'intro\nTO_CLAUDE: ask Claude for edge cases',
    claude: '',
  };
  const sent = [];
  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
      if (speaker === 'claude' && sent.length === 1) {
        state.claude = 'TO_CODEX: add a timeout test';
      }
      if (speaker === 'codex' && sent.length === 2) {
        state.codex =
          'header\nintro\nTO_CLAUDE: ask Claude for edge cases\nEND_CONVO\nEND_CONVO';
      }
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 3,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nask Claude for edge cases' },
    { speaker: 'codex', text: '[From Claude]\nadd a timeout test' },
  ]);
  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 2);
  assert.equal(result.activeSpeaker, 'codex');
  assert.deepEqual(result.seenMessages, [
    seen('codex', 'claude', 'ask Claude for edge cases', 'codex:TO_CLAUDE: ask Claude for edge cases', 1),
    seen('claude', 'codex', 'add a timeout test', 'claude:TO_CODEX: add a timeout test', 1),
  ]);
});

test('relay forwards a second identical relay line exactly once as occurrence 2', async () => {
  const state = {
    codex: 'TO_CLAUDE: ask Claude for edge cases',
    claude: '',
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
      if (speaker === 'claude' && sent.length === 1) {
        state.claude = 'TO_CODEX: add a timeout test';
      }
      if (speaker === 'codex' && sent.length === 2) {
        state.codex = [
          'header',
          'TO_CLAUDE: ask Claude for edge cases',
          'TO_CLAUDE: ask Claude for edge cases',
        ].join('\n');
      }
    },
    sleep: async () => {},
  });

  const result = await relay.run({
    codexPane: 'codex',
    claudePane: 'claude',
    maxRounds: 3,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nask Claude for edge cases' },
    { speaker: 'codex', text: '[From Claude]\nadd a timeout test' },
    { speaker: 'claude', text: '[From Codex]\nask Claude for edge cases' },
  ]);
  assert.equal(result.stopReason, 'max-rounds');
  assert.equal(result.rounds, 3);
  assert.equal(result.activeSpeaker, 'claude');
  assert.deepEqual(result.seenMessages, [
    seen(
      'codex',
      'claude',
      'ask Claude for edge cases',
      'codex:TO_CLAUDE: ask Claude for edge cases',
      1
    ),
    seen('claude', 'codex', 'add a timeout test', 'claude:TO_CODEX: add a timeout test', 1),
    seen(
      'codex',
      'claude',
      'ask Claude for edge cases',
      'codex:TO_CLAUDE: ask Claude for edge cases',
      2
    ),
  ]);
});

test('relay forwards a final relay message when END_CONVO appears and then stops', async () => {
  const reads = {
    codex: ['TO_CLAUDE: wrap up now\nEND_CONVO'],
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
    maxRounds: 4,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, [
    { speaker: 'claude', text: '[From Codex]\nwrap up now' },
  ]);
  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 1);
  assert.equal(result.activeSpeaker, 'claude');
  assert.deepEqual(result.seenMessages, [
    seen('codex', 'claude', 'wrap up now', 'codex:TO_CLAUDE: wrap up now', 1),
  ]);
});

test('relay stops immediately when END_CONVO appears without a message', async () => {
  const reads = {
    codex: ['END_CONVO'],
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
    maxRounds: 4,
    pollIntervalMs: 0,
  });

  assert.deepEqual(sent, []);
  assert.equal(result.stopReason, 'end-convo');
  assert.equal(result.rounds, 0);
  assert.equal(result.activeSpeaker, 'codex');
  assert.deepEqual(result.seenMessages, []);
});
