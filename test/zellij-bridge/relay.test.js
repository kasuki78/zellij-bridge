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

test('relay keeps the active speaker on empty polls until it receives a relay message', async () => {
  const reads = {
    codex: ['TO_CLAUDE: ask Claude for edge cases'],
    claude: ['', 'TO_CODEX: add a timeout test'],
  };
  const readSpeakers = [];
  const sent = [];

  const relay = createRelay({
    readPane: async (speaker) => {
      readSpeakers.push(speaker);
      return reads[speaker].shift() ?? '';
    },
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
  assert.deepEqual(readSpeakers, ['codex', 'claude', 'claude']);
});

test('relay does not forward the same protocol message twice or consume a round for it', async () => {
  const reads = {
    codex: [
      'TO_CLAUDE: ask Claude for edge cases',
      'TO_CLAUDE: ask Claude for edge cases',
      'TO_CLAUDE: final follow-up',
    ],
    claude: ['TO_CODEX: add a timeout test'],
  };
  const readSpeakers = [];
  const sent = [];
  const relay = createRelay({
    readPane: async (speaker) => {
      readSpeakers.push(speaker);
      return reads[speaker].shift() ?? '';
    },
    sendToPane: async (speaker, text) => sent.push({ speaker, text }),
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
    { speaker: 'claude', text: '[From Codex]\nfinal follow-up' },
  ]);
  assert.equal(result.stopReason, 'max-rounds');
  assert.equal(result.rounds, 3);
  assert.equal(result.activeSpeaker, 'claude');
  assert.deepEqual(readSpeakers, ['codex', 'claude', 'codex', 'codex']);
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
});
