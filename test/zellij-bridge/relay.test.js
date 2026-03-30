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
