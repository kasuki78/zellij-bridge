const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('list returns normalized panes from zellij JSON output', async () => {
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        {
          id: 'terminal_1',
          pane_name: 'logs',
          command: 'tail -f app.log',
          cwd: '/tmp/app',
          is_focused: true,
          tab_name: 'dev',
          tab_position: 0,
        },
      ]),
  });

  const panes = await bridge.list();

  assert.deepEqual(panes, [
    {
      id: 'terminal_1',
      name: 'logs',
      command: 'tail -f app.log',
      cwd: '/tmp/app',
      focused: true,
      floating: false,
      exited: false,
      tabName: 'dev',
      tabPosition: 0,
    },
  ]);
});
