const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('read dumps a specific pane and marks it as read', async () => {
  let markedPaneId = null;
  let capturedArgs = null;
  const bridge = createBridge({
    runZellij: async (args) => {
      capturedArgs = args;
      return 'build output';
    },
    guardStore: {
      markRead: (paneId) => {
        markedPaneId = paneId;
      },
      requireRead: () => {},
    },
  });

  const output = await bridge.read('terminal_2');

  assert.equal(output, 'build output');
  assert.equal(markedPaneId, 'terminal_2');
  assert.deepEqual(capturedArgs, ['action', 'dump-screen', '--full', '--pane-id', 'terminal_2']);
});

test('read prefixes the zellij session when provided', async () => {
  let capturedArgs = null;
  const bridge = createBridge({
    session: 'dev',
    runZellij: async (args) => {
      capturedArgs = args;
      return 'build output';
    },
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  await bridge.read('terminal_2');

  assert.deepEqual(capturedArgs, ['--session', 'dev', 'action', 'dump-screen', '--full', '--pane-id', 'terminal_2']);
});
