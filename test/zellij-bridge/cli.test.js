const test = require('node:test');
const assert = require('node:assert/strict');

const { parseArgv, formatHelp, runCli } = require('../../lib/zellij-bridge/cli');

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

test('parseArgv parses relay command with defaults and options', () => {
  assert.deepEqual(parseArgv(['relay', '--codex-pane', 'terminal_1', '--claude-pane', 'terminal_2']), {
    command: 'relay',
    args: {
      codexPane: 'terminal_1',
      claudePane: 'terminal_2',
      maxRounds: null,
      pollIntervalMs: null,
    },
    options: { json: false, session: null },
  });

  assert.deepEqual(
    parseArgv([
      'relay',
      '--claude-pane',
      'claude',
      '--max-rounds',
      '3',
      '--poll-interval-ms',
      '0',
      '--codex-pane',
      'codex',
    ]),
    {
      command: 'relay',
      args: {
        codexPane: 'codex',
        claudePane: 'claude',
        maxRounds: 3,
        pollIntervalMs: 0,
      },
      options: { json: false, session: null },
    }
  );
});

test('formatHelp describes available commands', () => {
  assert.match(formatHelp(), /zellij-bridge list/);
  assert.match(formatHelp(), /zellij-bridge run/);
  assert.match(formatHelp(), /zellij-bridge relay --codex-pane <pane-target> --claude-pane <pane-target>/);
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

test('parseArgv rejects invalid relay numeric options and missing pane flags', () => {
  assert.throws(
    () => parseArgv(['relay', '--codex-pane', 'codex', '--claude-pane', 'claude', '--max-rounds', '0']),
    /--max-rounds must be a positive integer/
  );
  assert.throws(
    () => parseArgv(['relay', '--codex-pane', 'codex', '--claude-pane', 'claude', '--max-rounds', '3.5']),
    /--max-rounds must be a positive integer/
  );
  assert.throws(
    () => parseArgv(['relay', '--codex-pane', 'codex', '--claude-pane', 'claude', '--max-rounds', '10ms']),
    /--max-rounds must be a positive integer/
  );
  assert.throws(
    () =>
      parseArgv([
        'relay',
        '--codex-pane',
        'codex',
        '--claude-pane',
        'claude',
        '--poll-interval-ms',
        '-1',
      ]),
    /--poll-interval-ms must be a non-negative integer/
  );
  assert.throws(
    () =>
      parseArgv([
        'relay',
        '--codex-pane',
        'codex',
        '--claude-pane',
        'claude',
        '--poll-interval-ms',
        '3.5',
      ]),
    /--poll-interval-ms must be a non-negative integer/
  );
  assert.throws(
    () =>
      parseArgv([
        'relay',
        '--codex-pane',
        'codex',
        '--claude-pane',
        'claude',
        '--poll-interval-ms',
        '10ms',
      ]),
    /--poll-interval-ms must be a non-negative integer/
  );
  assert.throws(
    () =>
      parseArgv([
        'relay',
        '--codex-pane',
        'codex',
        '--claude-pane',
        'claude',
        '--max-rounds',
        '--poll-interval-ms',
        '5',
      ]),
    /relay requires a value after --max-rounds/
  );
  assert.throws(
    () =>
      parseArgv([
        'relay',
        '--codex-pane',
        'codex',
        '--claude-pane',
        'claude',
        '--poll-interval-ms',
        '--max-rounds',
        '5',
      ]),
    /relay requires a value after --poll-interval-ms/
  );
  assert.throws(() => parseArgv(['relay', '--claude-pane', 'claude']), /relay requires --codex-pane <pane-target>/);
  assert.throws(() => parseArgv(['relay', '--codex-pane', 'codex']), /relay requires --claude-pane <pane-target>/);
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

test('runCli emits relay results as pretty JSON without --json', async () => {
  const readState = {
    terminal_1: 'TO_CLAUDE: summarize the failing test',
    terminal_2: '',
  };
  const readPanes = new Set();
  const calls = [];

  const output = await runCli(
    ['relay', '--codex-pane', 'terminal_1', '--claude-pane', 'terminal_2', '--max-rounds', '1', '--poll-interval-ms', '0'],
    {
      runZellij: async (args) => {
        calls.push(args);
        if (args[0] === 'action' && args[1] === 'dump-screen') {
          const paneIndex = args.indexOf('--pane-id');
          return readState[args[paneIndex + 1]] ?? '';
        }
        return '';
      },
      guardStore: {
        markRead: (paneId) => {
          readPanes.add(paneId);
        },
        requireRead: (paneId) => {
          assert.ok(readPanes.has(paneId), `expected ${paneId} to be marked read`);
        },
      },
      sleep: async () => {},
    }
  );

  assert.deepEqual(JSON.parse(output), {
    stopReason: 'max-rounds',
    rounds: 1,
    activeSpeaker: 'claude',
    seenMessages: [
      {
        speaker: 'codex',
        target: 'claude',
        body: 'summarize the failing test',
        dedupeKey: 'codex:TO_CLAUDE: summarize the failing test',
        occurrence: 1,
      },
    ],
  });
  assert.deepEqual(calls, [
    ['action', 'dump-screen', '--full', '--pane-id', 'terminal_1'],
    ['action', 'dump-screen', '--full', '--pane-id', 'terminal_2'],
    ['action', 'write-chars', '--pane-id', 'terminal_2', '[From Codex]\nsummarize the failing test'],
    ['action', 'send-keys', '--pane-id', 'terminal_2', 'Enter'],
  ]);
});

test('runCli emits stable json for relay when requested', async () => {
  const readState = {
    terminal_1: 'TO_CLAUDE: summarize the failing test',
    terminal_2: '',
  };
  const readPanes = new Set();

  const output = await runCli(
    ['--json', 'relay', '--codex-pane', 'terminal_1', '--claude-pane', 'terminal_2', '--max-rounds', '1', '--poll-interval-ms', '0'],
    {
      runZellij: async (args) => {
        if (args[0] === 'action' && args[1] === 'dump-screen') {
          const paneIndex = args.indexOf('--pane-id');
          return readState[args[paneIndex + 1]] ?? '';
        }
        return '';
      },
      guardStore: {
        markRead: (paneId) => {
          readPanes.add(paneId);
        },
        requireRead: (paneId) => {
          assert.ok(readPanes.has(paneId), `expected ${paneId} to be marked read`);
        },
      },
      sleep: async () => {},
    }
  );

  assert.deepEqual(JSON.parse(output), {
    ok: true,
    command: 'relay',
    session: null,
    stopReason: 'max-rounds',
    rounds: 1,
    activeSpeaker: 'claude',
    seenMessages: [
      {
        speaker: 'codex',
        target: 'claude',
        body: 'summarize the failing test',
        dedupeKey: 'codex:TO_CLAUDE: summarize the failing test',
        occurrence: 1,
      },
    ],
  });
});
