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
  assert.deepEqual(result.seenMessages, ['codex:TO_CLAUDE: summarize the failing test@0']);
});

test('relay ignores a stale inactive-pane END_CONVO at startup', async () => {
  const state = {
    codex: 'TO_CLAUDE: summarize the failing test',
    claude: 'END_CONVO',
  };
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => state[speaker],
    sendToPane: async (speaker, text) => {
      sent.push({ speaker, text });
      if (speaker === 'claude' && sent.length === 1) {
        state.claude = 'TO_CODEX: add a timeout test';
      }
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
    'codex:TO_CLAUDE: summarize the failing test@0',
    'claude:TO_CODEX: add a timeout test@0',
  ]);
});

test('relay suppresses the same relay marker when only unrelated text is appended', async () => {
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
        state.codex = 'TO_CLAUDE: ask Claude for edge cases\nextra notes\nEND_CONVO';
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
    'codex:TO_CLAUDE: ask Claude for edge cases@0',
    'claude:TO_CODEX: add a timeout test@0',
  ]);
});

test('relay forwards the same relay text again on a later valid turn', async () => {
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
        state.codex = 'status\nTO_CLAUDE: ask Claude for edge cases';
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
    'codex:TO_CLAUDE: ask Claude for edge cases@0',
    'claude:TO_CODEX: add a timeout test@0',
    'codex:TO_CLAUDE: ask Claude for edge cases@1',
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
  assert.deepEqual(result.seenMessages, ['codex:TO_CLAUDE: wrap up now@0']);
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
