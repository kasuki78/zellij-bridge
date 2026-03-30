const test = require('node:test');
const assert = require('node:assert/strict');

const { runCli } = require('../../lib/zellij-bridge/cli');

test('runCli invalid argument errors classify predictably', async () => {
  await assert.rejects(
    () => runCli(['wait-output', 'logs']),
    (error) => error.code === 'INVALID_ARGUMENT' && /requires either --contains/.test(error.message)
  );
});

test('runCli pane lookup errors classify predictably', async () => {
  await assert.rejects(
    () =>
      runCli(['resolve', 'logs'], {
        runZellij: async () => JSON.stringify([{ id: 'terminal_1', pane_name: 'server' }]),
      }),
    (error) => error.code === 'PANE_NOT_FOUND' && /pane target not found: logs/.test(error.message)
  );
});
