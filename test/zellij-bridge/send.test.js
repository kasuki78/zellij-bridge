const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('send refuses to write to an unread pane', async () => {
  const bridge = createBridge({
    runZellij: async () => '',
    guardStore: {
      markRead: () => {},
      requireRead: () => {
        throw new Error('must read pane before send');
      },
    },
  });

  await assert.rejects(() => bridge.send('terminal_3', 'npm test'), /must read pane before send/);
});

test('send writes chars to a specific pane after guard passes', async () => {
  let capturedArgs = null;
  const bridge = createBridge({
    runZellij: async (args) => {
      capturedArgs = args;
      return '';
    },
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  await bridge.send('terminal_3', 'npm test');

  assert.deepEqual(capturedArgs, ['action', 'write-chars', '--pane-id', 'terminal_3', 'npm test']);
});

test('sendLine writes chars and presses Enter on the same pane target', async () => {
  const calls = [];
  const bridge = createBridge({
    runZellij: async (args) => {
      calls.push(args);
      return '';
    },
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  await bridge.sendLine('terminal_3', 'npm test');

  assert.deepEqual(calls, [
    ['action', 'write-chars', '--pane-id', 'terminal_3', 'npm test'],
    ['action', 'send-keys', '--pane-id', 'terminal_3', 'Enter'],
  ]);
});
