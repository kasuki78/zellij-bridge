const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('read resolves an exact pane name to its id', async () => {
  const calls = [];
  const bridge = createBridge({
    runZellij: async (args) => {
      calls.push(args);
      if (args.includes('list-panes')) {
        return JSON.stringify([
          { id: 'terminal_1', pane_name: 'server' },
          { id: 'terminal_2', pane_name: 'logs' },
        ]);
      }
      return 'log output';
    },
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  const output = await bridge.read('logs');

  assert.equal(output, 'log output');
  assert.deepEqual(calls[0], ['action', 'list-panes', '--json', '-a', '-c', '-s', '-t']);
  assert.deepEqual(calls[1], ['action', 'dump-screen', '--full', '--pane-id', 'terminal_2']);
});

test('send rejects ambiguous pane names', async () => {
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_1', pane_name: 'logs' },
        { id: 'terminal_2', pane_name: 'logs' },
      ]),
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  await assert.rejects(() => bridge.send('logs', 'npm test'), /pane target is ambiguous: logs/);
});

test('enter rejects unknown pane names', async () => {
  const bridge = createBridge({
    runZellij: async () => JSON.stringify([{ id: 'terminal_1', pane_name: 'server' }]),
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  await assert.rejects(() => bridge.enter('logs'), /pane target not found: logs/);
});

test('resolve returns pane metadata for a named pane', async () => {
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_1', pane_name: 'server' },
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
  });

  const resolved = await bridge.resolve('logs');

  assert.deepEqual(resolved, {
    target: 'logs',
    paneId: 'terminal_2',
    pane: {
      id: 'terminal_2',
      name: 'logs',
      command: 'tail -f app.log',
      cwd: null,
      focused: false,
      floating: false,
      exited: false,
      tabName: null,
      tabPosition: null,
    },
  });
});
