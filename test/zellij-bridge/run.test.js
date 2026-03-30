const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge, runCli } = require('../../lib/zellij-bridge/cli');

test('run launches a named pane command', async () => {
  let capturedArgs = null;
  const bridge = createBridge({
    runZellij: async (args) => {
      capturedArgs = args;
      return 'terminal_4\n';
    },
  });

  const paneId = await bridge.run({ name: 'logs', command: ['tail', '-f', 'app.log'] });

  assert.equal(paneId, 'terminal_4');
  assert.deepEqual(capturedArgs, ['run', '--name', 'logs', '--', 'tail', '-f', 'app.log']);
});

test('runCli prints help output', async () => {
  const output = await runCli(['help'], {
    runZellij: async () => '',
  });

  assert.match(output, /Usage:/);
});

test('runCli emits stable json for send when requested', async () => {
  const output = await runCli(['--json', 'send', 'terminal_9', '--', 'npm test'], {
    runZellij: async () => '',
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'send',
    session: null,
    paneId: 'terminal_9',
  });
});

test('runCli emits stable json for send-line when requested', async () => {
  const output = await runCli(['--json', 'send-line', 'terminal_9', '--', 'npm test'], {
    runZellij: async () => '',
    guardStore: {
      markRead: () => {},
      requireRead: () => {},
    },
  });

  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'send-line',
    session: null,
    paneId: 'terminal_9',
  });
});

test('runCli emits stable json for resolve when requested', async () => {
  const output = await runCli(['--json', 'resolve', 'logs'], {
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
  });

  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'resolve',
    session: null,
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

test('runCli emits stable json for wait-output when requested', async () => {
  const output = await runCli(
    ['--json', 'wait-output', 'logs', '--contains', 'ready', '--attempts', '1', '--interval-ms', '10'],
    {
      runZellij: async () =>
        JSON.stringify([
          { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
        ]),
      sleep: async () => {},
      maxAttempts: 20,
      pollIntervalMs: 500,
      readFromResolvedPane: async () => 'ready',
    }
  );

  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'wait-output',
    session: null,
    target: 'logs',
    paneId: 'terminal_2',
    matched: 'ready',
  });
});

test('runCli passes wait-output overrides through to the bridge', async () => {
  let capturedCriteria = null;
  const output = await runCli(['--json', 'wait-output', 'logs', '--contains', 'ready', '--attempts', '3', '--interval-ms', '25'], {
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    sleep: async () => {},
    waitOutputImpl: async (_target, criteria) => {
      capturedCriteria = criteria;
      return { target: 'logs', paneId: 'terminal_2', matched: 'ready' };
    },
  });

  assert.deepEqual(capturedCriteria, { contains: 'ready', regex: null, attempts: 3, intervalMs: 25 });
  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'wait-output',
    session: null,
    target: 'logs',
    paneId: 'terminal_2',
    matched: 'ready',
  });
});

test('runCli passes wait-output regex criteria through to the bridge', async () => {
  let capturedCriteria = null;
  const output = await runCli(['--json', 'wait-output', 'logs', '--regex', 'ready\\s+\\d+'], {
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    waitOutputImpl: async (_target, criteria) => {
      capturedCriteria = criteria;
      return { target: 'logs', paneId: 'terminal_2', matched: 'ready 42' };
    },
  });

  assert.deepEqual(capturedCriteria, { contains: null, regex: 'ready\\s+\\d+', attempts: null, intervalMs: null });
  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'wait-output',
    session: null,
    target: 'logs',
    paneId: 'terminal_2',
    matched: 'ready 42',
  });
});
