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

test('parseRelayOutput preserves a relay message when END_CONVO is older', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: [
      'END_CONVO',
      'status update',
      'TO_CLAUDE: newer summary',
    ].join('\n'),
  });

  assert.deepEqual(result, {
    stop: false,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'newer summary',
      dedupeKey: 'codex:TO_CLAUDE: newer summary',
    },
  });
});

test('parseRelayOutput preserves a final relay message when END_CONVO is newer', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: 'TO_CLAUDE: final summary\nEND_CONVO\n',
  });

  assert.deepEqual(result, {
    stop: true,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'final summary',
      dedupeKey: 'codex:TO_CLAUDE: final summary',
    },
  });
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

test('parseRelayOutput ignores opposite-speaker markers', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: [
      'TO_CODEX: do not use this marker',
      'intermediate text',
      'TO_CLAUDE: use this marker',
    ].join('\n'),
  });

  assert.deepEqual(result, {
    stop: false,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'use this marker',
      dedupeKey: 'codex:TO_CLAUDE: use this marker',
    },
  });
});

test('parseRelayOutput skips empty marker lines in favor of an older valid marker', () => {
  const result = parseRelayOutput({
    speaker: 'codex',
    output: [
      'TO_CLAUDE: older valid marker',
      'TO_CLAUDE:',
      'END_CONVO',
    ].join('\n'),
  });

  assert.deepEqual(result, {
    stop: true,
    message: {
      speaker: 'codex',
      target: RELAY_TARGETS.claude,
      body: 'older valid marker',
      dedupeKey: 'codex:TO_CLAUDE: older valid marker',
    },
  });
});

test('parseRelayOutput rejects an unknown speaker with a stable error message', async () => {
  assert.throws(
    () =>
      parseRelayOutput({
        speaker: 'unknown',
        output: 'TO_CLAUDE: ignored',
      }),
    /unknown relay speaker: unknown/
  );
});
