const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('enter sends the Enter key to a specific pane', async () => {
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

  await bridge.enter('terminal_5');

  assert.deepEqual(capturedArgs, ['action', 'send-keys', '--pane-id', 'terminal_5', 'Enter']);
});
