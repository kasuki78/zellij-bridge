const test = require('node:test');
const assert = require('node:assert/strict');

const {
  BridgeError,
  classifyError,
  serializeError,
} = require('../../lib/zellij-bridge/errors');

test('classifyError preserves explicit bridge errors', () => {
  const error = new BridgeError('PANE_NOT_FOUND', 'pane target not found: logs');

  const classified = classifyError(error);

  assert.equal(classified.code, 'PANE_NOT_FOUND');
  assert.equal(classified.message, 'pane target not found: logs');
});

test('classifyError maps common plain errors to stable codes', () => {
  assert.equal(classifyError(new Error('must read pane before send: terminal_1')).code, 'GUARD_REQUIRED');
  assert.equal(classifyError(new Error('read expired for pane: terminal_1')).code, 'GUARD_EXPIRED');
  assert.equal(classifyError(new Error('pane target is ambiguous: logs')).code, 'PANE_AMBIGUOUS');
  assert.equal(classifyError(new Error('pane target not found: logs')).code, 'PANE_NOT_FOUND');
  assert.equal(classifyError(new Error('wait-output timed out for logs after 3 attempts')).code, 'WAIT_TIMEOUT');
  assert.equal(classifyError(new Error('There is no active session!')).code, 'NO_ACTIVE_SESSION');
  assert.equal(classifyError(new Error('unknown command: nope')).code, 'INVALID_ARGUMENT');
});

test('serializeError returns stable json payload', () => {
  const payload = JSON.parse(serializeError(new Error('There is no active session!'), true));

  assert.deepEqual(payload, {
    ok: false,
    error: {
      code: 'NO_ACTIVE_SESSION',
      message: 'There is no active session!',
    },
  });
});

test('serializeError returns human-readable text for non-json mode', () => {
  assert.equal(
    serializeError(new Error('pane target not found: logs'), false),
    'error [PANE_NOT_FOUND]: pane target not found: logs\n'
  );
});
