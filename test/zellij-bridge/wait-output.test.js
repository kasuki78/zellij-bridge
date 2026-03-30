const test = require('node:test');
const assert = require('node:assert/strict');

const { createBridge } = require('../../lib/zellij-bridge/cli');

test('waitOutput polls until the target text appears', async () => {
  const sleeps = [];
  let readCount = 0;
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    maxAttempts: 3,
    pollIntervalMs: 40,
    readFromResolvedPane: async () => {
      readCount += 1;
      return readCount < 3 ? 'booting' : 'server ready';
    },
  });

  const result = await bridge.waitOutput('logs', { contains: 'ready', regex: null });

  assert.deepEqual(result, {
    target: 'logs',
    paneId: 'terminal_2',
    matched: 'server ready',
  });
  assert.equal(readCount, 3);
  assert.deepEqual(sleeps, [40, 40]);
});

test('waitOutput fails after max attempts when text never appears', async () => {
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    sleep: async () => {},
    maxAttempts: 2,
    readFromResolvedPane: async () => 'still booting',
  });

  await assert.rejects(
    () => bridge.waitOutput('logs', { contains: 'ready', regex: null }),
    /wait-output timed out for logs after 2 attempts/
  );
});

test('waitOutput respects per-call attempts and interval overrides', async () => {
  const sleeps = [];
  let readCount = 0;
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    maxAttempts: 10,
    pollIntervalMs: 500,
    readFromResolvedPane: async () => {
      readCount += 1;
      return 'still booting';
    },
  });

  await assert.rejects(
    () => bridge.waitOutput('logs', { contains: 'ready', regex: null, attempts: 3, intervalMs: 25 }),
    /wait-output timed out for logs after 3 attempts/
  );

  assert.equal(readCount, 3);
  assert.deepEqual(sleeps, [25, 25]);
});

test('waitOutput matches regex patterns', async () => {
  let readCount = 0;
  const bridge = createBridge({
    runZellij: async () =>
      JSON.stringify([
        { id: 'terminal_2', pane_name: 'logs', command: 'tail -f app.log' },
      ]),
    sleep: async () => {},
    maxAttempts: 3,
    readFromResolvedPane: async () => {
      readCount += 1;
      return readCount < 2 ? 'booting' : 'server ready 42';
    },
  });

  const result = await bridge.waitOutput('logs', { contains: null, regex: 'ready\\s+\\d+' });

  assert.deepEqual(result, {
    target: 'logs',
    paneId: 'terminal_2',
    matched: 'server ready 42',
  });
});
