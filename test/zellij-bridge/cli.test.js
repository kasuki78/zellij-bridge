const test = require('node:test');
const assert = require('node:assert/strict');

const { parseArgv, formatHelp } = require('../../lib/zellij-bridge/cli');

test('parseArgv parses the list command', () => {
  assert.deepEqual(parseArgv(['list']), {
    command: 'list',
    args: {},
    options: { json: false, session: null },
  });
});

test('parseArgv parses read and send commands', () => {
  assert.deepEqual(parseArgv(['read', 'terminal_2']), {
    command: 'read',
    args: { paneId: 'terminal_2' },
    options: { json: false, session: null },
  });

  assert.deepEqual(parseArgv(['send', 'terminal_3', '--', 'npm', 'test']), {
    command: 'send',
    args: { paneId: 'terminal_3', text: 'npm test' },
    options: { json: false, session: null },
  });

  assert.deepEqual(parseArgv(['send-line', 'logs', '--', 'npm', 'test']), {
    command: 'send-line',
    args: { paneId: 'logs', text: 'npm test' },
    options: { json: false, session: null },
  });
});

test('parseArgv parses run command with optional name', () => {
  assert.deepEqual(parseArgv(['run', '--name', 'logs', '--', 'tail', '-f', 'app.log']), {
    command: 'run',
    args: { name: 'logs', command: ['tail', '-f', 'app.log'] },
    options: { json: false, session: null },
  });
});

test('formatHelp describes available commands', () => {
  assert.match(formatHelp(), /zellij-bridge list/);
  assert.match(formatHelp(), /zellij-bridge run/);
  assert.match(formatHelp(), /zellij-bridge resolve <pane-target>/);
  assert.match(formatHelp(), /zellij-bridge read <pane-target>/);
  assert.match(formatHelp(), /zellij-bridge send-line <pane-target> -- <text>/);
});

test('parseArgv supports global session and json options', () => {
  assert.deepEqual(parseArgv(['--session', 'dev', '--json', 'enter', 'terminal_7']), {
    command: 'enter',
    args: { paneId: 'terminal_7' },
    options: { json: true, session: 'dev' },
  });
});

test('parseArgv parses resolve command', () => {
  assert.deepEqual(parseArgv(['resolve', 'logs']), {
    command: 'resolve',
    args: { target: 'logs' },
    options: { json: false, session: null },
  });
});

test('parseArgv parses wait-output command', () => {
  assert.deepEqual(parseArgv(['wait-output', 'logs', '--contains', 'server ready']), {
    command: 'wait-output',
    args: { target: 'logs', contains: 'server ready', regex: null, attempts: null, intervalMs: null },
    options: { json: false, session: null },
  });

  assert.deepEqual(
    parseArgv(['wait-output', 'logs', '--contains', 'server ready', '--attempts', '8', '--interval-ms', '250']),
    {
      command: 'wait-output',
      args: { target: 'logs', contains: 'server ready', regex: null, attempts: 8, intervalMs: 250 },
      options: { json: false, session: null },
    }
  );
});

test('parseArgv rejects invalid wait-output numeric options', () => {
  assert.throws(
    () => parseArgv(['wait-output', 'logs', '--contains', 'ready', '--attempts', '0']),
    /--attempts must be a positive integer/
  );
  assert.throws(
    () => parseArgv(['wait-output', 'logs', '--contains', 'ready', '--interval-ms', '-1']),
    /--interval-ms must be a non-negative integer/
  );
});

test('parseArgv supports wait-output before contains option ordering', () => {
  assert.deepEqual(parseArgv(['wait-output', 'logs', '--attempts', '5', '--contains', 'ready']), {
    command: 'wait-output',
    args: { target: 'logs', contains: 'ready', regex: null, attempts: 5, intervalMs: null },
    options: { json: false, session: null },
  });
});

test('parseArgv parses wait-output regex mode', () => {
  assert.deepEqual(parseArgv(['wait-output', 'logs', '--regex', 'ready\\s+\\d+']), {
    command: 'wait-output',
    args: { target: 'logs', contains: null, regex: 'ready\\s+\\d+', attempts: null, intervalMs: null },
    options: { json: false, session: null },
  });
});

test('parseArgv rejects wait-output without contains or regex', () => {
  assert.throws(
    () => parseArgv(['wait-output', 'logs']),
    /wait-output requires either --contains <text> or --regex <pattern>/
  );
  assert.throws(
    () => parseArgv(['wait-output', 'logs', '--contains', 'ready', '--regex', 'ready']),
    /wait-output accepts only one of --contains or --regex/
  );
  assert.throws(
    () => parseArgv(['wait-output', 'logs', '--regex', '[']),
    /invalid regex pattern/
  );
});

test('parseArgv supports wait-output regex before attempts option ordering', () => {
  assert.deepEqual(parseArgv(['wait-output', 'logs', '--regex', 'ready', '--attempts', '5']), {
    command: 'wait-output',
    args: { target: 'logs', contains: null, regex: 'ready', attempts: 5, intervalMs: null },
    options: { json: false, session: null },
  });
});
