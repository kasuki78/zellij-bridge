const { createGuardStore } = require('./guard');
const { classifyError } = require('./errors');
const { createRelay } = require('./relay');
const { runZellij: defaultRunZellij } = require('./zellij');

function normalizePane(pane) {
  return {
    id: pane.id,
    name: pane.pane_name ?? null,
    command: pane.command ?? null,
    cwd: pane.cwd ?? null,
    focused: pane.is_focused ?? false,
    floating: pane.is_floating ?? false,
    exited: pane.is_exited ?? false,
    tabName: pane.tab_name ?? null,
    tabPosition: pane.tab_position ?? null,
  };
}

function withSessionArgs(session, args) {
  if (!session) {
    return args;
  }
  return ['--session', session, ...args];
}

function looksLikePaneId(target) {
  return /^terminal_\d+$/.test(target) || /^plugin_\d+$/.test(target) || /^\d+$/.test(target);
}

function parsePositiveInteger(value, flagName) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new Error(`${flagName} must be a positive integer`);
  }
  return Number(value);
}

function parseNonNegativeInteger(value, flagName) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new Error(`${flagName} must be a non-negative integer`);
  }
  return Number(value);
}

function createBridge(options = {}) {
  const runZellij = options.runZellij ?? defaultRunZellij;
  const guardStore = options.guardStore ?? createGuardStore();
  const session = options.session ?? null;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const maxAttempts = options.maxAttempts ?? 20;
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  const relayMaxRounds = options.relayMaxRounds ?? 6;
  const relayPollIntervalMs = options.relayPollIntervalMs ?? 500;

  async function listPanes() {
    const output = await runZellij(
      withSessionArgs(session, ['action', 'list-panes', '--json', '-a', '-c', '-s', '-t'])
    );
    return JSON.parse(output).map(normalizePane);
  }

  async function resolvePaneTarget(target) {
    if (looksLikePaneId(target)) {
      return /^\d+$/.test(target) ? `terminal_${target}` : target;
    }

    const panes = await listPanes();
    const matches = panes.filter((pane) => pane.name === target);

    if (matches.length === 1) {
      return matches[0].id;
    }
    if (matches.length > 1) {
      throw new Error(`pane target is ambiguous: ${target}`);
    }
    throw new Error(`pane target not found: ${target}`);
  }

  async function resolvePane(target) {
    if (looksLikePaneId(target)) {
      const paneId = await resolvePaneTarget(target);
      return { target, paneId, pane: null };
    }

    const panes = await listPanes();
    const matches = panes.filter((pane) => pane.name === target);

    if (matches.length === 1) {
      return { target, paneId: matches[0].id, pane: matches[0] };
    }
    if (matches.length > 1) {
      throw new Error(`pane target is ambiguous: ${target}`);
    }
    throw new Error(`pane target not found: ${target}`);
  }

  async function readFromResolvedPane(paneId) {
    if (typeof options.readFromResolvedPane === 'function') {
      return await options.readFromResolvedPane(paneId);
    }
    const output = await runZellij(
      withSessionArgs(session, ['action', 'dump-screen', '--full', '--pane-id', paneId])
    );
    guardStore.markRead(paneId);
    return output;
  }

  async function sendLineToResolvedPane(paneId, text) {
    guardStore.requireRead(paneId);
    await runZellij(withSessionArgs(session, ['action', 'write-chars', '--pane-id', paneId, text]));
    await runZellij(withSessionArgs(session, ['action', 'send-keys', '--pane-id', paneId, 'Enter']));
  }

  const relay = createRelay({
    readPane: async (_speaker, paneTarget) => {
      const { paneId } = await resolvePane(paneTarget);
      return await readFromResolvedPane(paneId);
    },
    sendToPane: async (_speaker, text, paneTarget) => {
      const { paneId } = await resolvePane(paneTarget);
      await sendLineToResolvedPane(paneId, text);
    },
    sleep,
  });

  return {
    async list() {
      return await listPanes();
    },

    async resolve(target) {
      return await resolvePane(target);
    },

    async read(target) {
      const { paneId } = await resolvePane(target);
      return await readFromResolvedPane(paneId);
    },

    async send(target, text) {
      const { paneId } = await resolvePane(target);
      guardStore.requireRead(paneId);
      await runZellij(withSessionArgs(session, ['action', 'write-chars', '--pane-id', paneId, text]));
    },

    async sendLine(target, text) {
      const { paneId } = await resolvePane(target);
      guardStore.requireRead(paneId);
      await runZellij(withSessionArgs(session, ['action', 'write-chars', '--pane-id', paneId, text]));
      await runZellij(withSessionArgs(session, ['action', 'send-keys', '--pane-id', paneId, 'Enter']));
    },

    async enter(target) {
      const { paneId } = await resolvePane(target);
      guardStore.requireRead(paneId);
      await runZellij(withSessionArgs(session, ['action', 'send-keys', '--pane-id', paneId, 'Enter']));
    },

    async run({ name, command }) {
      if (!Array.isArray(command) || command.length === 0) {
        throw new Error('run requires a command');
      }
      const args = ['run'];
      if (name) {
        args.push('--name', name);
      }
      args.push('--', ...command);
      const output = await runZellij(withSessionArgs(session, args));
      return output.trim();
    },

    async relay({ codexPane, claudePane, maxRounds = relayMaxRounds, pollIntervalMs: relayPollIntervalMsOverride = relayPollIntervalMs }) {
      if (!codexPane) {
        throw new Error('relay requires --codex-pane <pane-target>');
      }
      if (!claudePane) {
        throw new Error('relay requires --claude-pane <pane-target>');
      }
      const effectiveMaxRounds = maxRounds ?? relayMaxRounds;
      const effectivePollIntervalMs =
        relayPollIntervalMsOverride ?? relayPollIntervalMs;
      return await relay.run({
        codexPane,
        claudePane,
        maxRounds: effectiveMaxRounds,
        pollIntervalMs: effectivePollIntervalMs,
      });
    },

    async waitOutput(target, criteria) {
      if (typeof options.waitOutputImpl === 'function') {
        return await options.waitOutputImpl(target, criteria);
      }

      const { paneId } = await resolvePane(target);
      const attempts = criteria.attempts ?? maxAttempts;
      const intervalMs = criteria.intervalMs ?? pollIntervalMs;
      const regex = criteria.regex ? new RegExp(criteria.regex) : null;
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const contents = await readFromResolvedPane(paneId);
        const matched =
          (criteria.contains && contents.includes(criteria.contains)) ||
          (regex && regex.test(contents));
        if (matched) {
          return { target, paneId, matched: contents };
        }
        if (attempt < attempts) {
          await sleep(intervalMs);
        }
      }
      throw new Error(`wait-output timed out for ${target} after ${attempts} attempts`);
    },
  };
}

function parseArgv(argv) {
  let index = 0;
  let json = false;
  let session = null;

  while (index < argv.length) {
    if (argv[index] === '--json') {
      json = true;
      index += 1;
      continue;
    }
    if (argv[index] === '--session') {
      if (!argv[index + 1]) {
        throw new Error('missing value after --session');
      }
      session = argv[index + 1];
      index += 2;
      continue;
    }
    break;
  }

  const command = argv[index];
  const rest = argv.slice(index + 1);
  const options = { json, session };

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    return { command: 'help', args: {}, options };
  }

  if (command === 'list') {
    return { command, args: {}, options };
  }

  if (command === 'resolve') {
    if (!rest[0]) {
      throw new Error('resolve requires <pane-target>');
    }
    return { command, args: { target: rest[0] }, options };
  }

  if (command === 'wait-output') {
    const target = rest[0];
    if (!target) {
      throw new Error('wait-output requires <pane-target>');
    }

    let contains = null;
    let regex = null;
    let attempts = null;
    let intervalMs = null;
    let waitIndex = 1;

    while (waitIndex < rest.length) {
      const flag = rest[waitIndex];
      if (flag === '--contains') {
        if (!rest[waitIndex + 1]) {
          throw new Error('wait-output requires --contains <text>');
        }
        if (regex) {
          throw new Error('wait-output accepts only one of --contains or --regex');
        }
        contains = rest[waitIndex + 1];
        waitIndex += 2;
        continue;
      }
      if (flag === '--regex') {
        if (!rest[waitIndex + 1]) {
          throw new Error('wait-output requires --regex <pattern>');
        }
        if (contains) {
          throw new Error('wait-output accepts only one of --contains or --regex');
        }
        try {
          new RegExp(rest[waitIndex + 1]);
        } catch (error) {
          throw new Error(`invalid regex pattern: ${rest[waitIndex + 1]}`);
        }
        regex = rest[waitIndex + 1];
        waitIndex += 2;
        continue;
      }
      if (flag === '--attempts') {
        if (!rest[waitIndex + 1]) {
          throw new Error('wait-output requires a value after --attempts');
        }
        attempts = parsePositiveInteger(rest[waitIndex + 1], '--attempts');
        waitIndex += 2;
        continue;
      }
      if (flag === '--interval-ms') {
        if (!rest[waitIndex + 1]) {
          throw new Error('wait-output requires a value after --interval-ms');
        }
        intervalMs = parseNonNegativeInteger(rest[waitIndex + 1], '--interval-ms');
        waitIndex += 2;
        continue;
      }
      throw new Error(`unknown wait-output option: ${flag}`);
    }

    if (!contains && !regex) {
      throw new Error('wait-output requires either --contains <text> or --regex <pattern>');
    }
    return { command, args: { target, contains, regex, attempts, intervalMs }, options };
  }

  if (command === 'read') {
    if (!rest[0]) {
      throw new Error('read requires <pane-target>');
    }
    return { command, args: { paneId: rest[0] }, options };
  }

  if (command === 'send') {
    const separatorIndex = rest.indexOf('--');
    const paneId = rest[0];
    if (!paneId) {
      throw new Error('send requires <pane-target>');
    }
    if (separatorIndex === -1) {
      throw new Error('send requires -- <text>');
    }
    const textParts = rest.slice(separatorIndex + 1);
    if (textParts.length === 0) {
      throw new Error('send requires text after --');
    }
    return { command, args: { paneId, text: textParts.join(' ') }, options };
  }

  if (command === 'send-line') {
    const separatorIndex = rest.indexOf('--');
    const paneId = rest[0];
    if (!paneId) {
      throw new Error('send-line requires <pane-target>');
    }
    if (separatorIndex === -1) {
      throw new Error('send-line requires -- <text>');
    }
    const textParts = rest.slice(separatorIndex + 1);
    if (textParts.length === 0) {
      throw new Error('send-line requires text after --');
    }
    return { command, args: { paneId, text: textParts.join(' ') }, options };
  }

  if (command === 'enter') {
    if (!rest[0]) {
      throw new Error('enter requires <pane-target>');
    }
    return { command, args: { paneId: rest[0] }, options };
  }

  if (command === 'run') {
    let name = null;
    let index = 0;
    while (index < rest.length && rest[index] !== '--') {
      if (rest[index] === '--name') {
        if (!rest[index + 1]) {
          throw new Error('run requires a value after --name');
        }
        name = rest[index + 1];
        index += 2;
        continue;
      }
      throw new Error(`unknown run option: ${rest[index]}`);
    }

    if (rest[index] !== '--') {
      throw new Error('run requires -- <command...>');
    }

    const commandParts = rest.slice(index + 1);
    if (commandParts.length === 0) {
      throw new Error('run requires a command');
    }
    return { command, args: { name, command: commandParts }, options };
  }

  if (command === 'relay') {
    let codexPane = null;
    let claudePane = null;
    let maxRounds = null;
    let relayPollIntervalMs = null;
    let index = 0;

    while (index < rest.length) {
      const flag = rest[index];
      if (flag === '--codex-pane') {
        if (rest[index + 1] === undefined || String(rest[index + 1]).startsWith('--')) {
          throw new Error('relay requires a value after --codex-pane');
        }
        codexPane = rest[index + 1];
        index += 2;
        continue;
      }
      if (flag === '--claude-pane') {
        if (rest[index + 1] === undefined || String(rest[index + 1]).startsWith('--')) {
          throw new Error('relay requires a value after --claude-pane');
        }
        claudePane = rest[index + 1];
        index += 2;
        continue;
      }
      if (flag === '--max-rounds') {
        if (rest[index + 1] === undefined || String(rest[index + 1]).startsWith('--')) {
          throw new Error('relay requires a value after --max-rounds');
        }
        maxRounds = parsePositiveInteger(rest[index + 1], '--max-rounds');
        index += 2;
        continue;
      }
      if (flag === '--poll-interval-ms') {
        if (rest[index + 1] === undefined || String(rest[index + 1]).startsWith('--')) {
          throw new Error('relay requires a value after --poll-interval-ms');
        }
        relayPollIntervalMs = parseNonNegativeInteger(rest[index + 1], '--poll-interval-ms');
        index += 2;
        continue;
      }
      throw new Error(`unknown relay option: ${flag}`);
    }

    if (!codexPane) {
      throw new Error('relay requires --codex-pane <pane-target>');
    }
    if (!claudePane) {
      throw new Error('relay requires --claude-pane <pane-target>');
    }

    return { command, args: { codexPane, claudePane, maxRounds, pollIntervalMs: relayPollIntervalMs }, options };
  }

  throw new Error(`unknown command: ${command}`);
}

function formatHelp() {
  return [
    'Usage:',
    '  zellij-bridge list',
    '  zellij-bridge resolve <pane-target>',
    '  zellij-bridge wait-output <pane-target> --contains <text>',
    '  zellij-bridge wait-output <pane-target> --regex <pattern>',
    '  zellij-bridge read <pane-target>',
    '  zellij-bridge send <pane-target> -- <text>',
    '  zellij-bridge send-line <pane-target> -- <text>',
    '  zellij-bridge enter <pane-target>',
    '  zellij-bridge run [--name <name>] -- <command...>',
    '  zellij-bridge relay --codex-pane <pane-target> --claude-pane <pane-target> [--max-rounds <n>] [--poll-interval-ms <n>]',
  ].join('\n');
}

async function runCli(argv, options = {}) {
  try {
    const parsed = parseArgv(argv);
    const bridge = createBridge({ ...options, session: parsed.options.session ?? options.session });

    const toJson = (payload) => JSON.stringify(payload, null, 2);

    if (parsed.command === 'help') {
      return formatHelp();
    }
    if (parsed.command === 'list') {
      const panes = await bridge.list();
      if (!parsed.options.json) {
        return toJson(panes);
      }
      return toJson({ ok: true, command: 'list', session: parsed.options.session, panes });
    }
    if (parsed.command === 'resolve') {
      const resolved = await bridge.resolve(parsed.args.target);
      if (!parsed.options.json) {
        return toJson(resolved);
      }
      return toJson({
        ok: true,
        command: 'resolve',
        session: parsed.options.session,
        ...resolved,
      });
    }
    if (parsed.command === 'wait-output') {
      const result = await bridge.waitOutput(parsed.args.target, {
        contains: parsed.args.contains,
        regex: parsed.args.regex,
        attempts: parsed.args.attempts,
        intervalMs: parsed.args.intervalMs,
      });
      if (!parsed.options.json) {
        return toJson(result);
      }
      return toJson({
        ok: true,
        command: 'wait-output',
        session: parsed.options.session,
        ...result,
      });
    }
    if (parsed.command === 'read') {
      const contents = await bridge.read(parsed.args.paneId);
      if (!parsed.options.json) {
        return contents;
      }
      return toJson({
        ok: true,
        command: 'read',
        session: parsed.options.session,
        paneId: parsed.args.paneId,
        contents,
      });
    }
    if (parsed.command === 'send') {
      await bridge.send(parsed.args.paneId, parsed.args.text);
      if (!parsed.options.json) {
        return '';
      }
      return toJson({ ok: true, command: 'send', session: parsed.options.session, paneId: parsed.args.paneId });
    }
    if (parsed.command === 'send-line') {
      await bridge.sendLine(parsed.args.paneId, parsed.args.text);
      if (!parsed.options.json) {
        return '';
      }
      return toJson({ ok: true, command: 'send-line', session: parsed.options.session, paneId: parsed.args.paneId });
    }
    if (parsed.command === 'enter') {
      await bridge.enter(parsed.args.paneId);
      if (!parsed.options.json) {
        return '';
      }
      return toJson({ ok: true, command: 'enter', session: parsed.options.session, paneId: parsed.args.paneId });
    }
    if (parsed.command === 'run') {
      const paneId = await bridge.run(parsed.args);
      if (!parsed.options.json) {
        return paneId;
      }
      return toJson({ ok: true, command: 'run', session: parsed.options.session, paneId });
    }
    if (parsed.command === 'relay') {
      const relayResult = await bridge.relay(parsed.args);
      if (!parsed.options.json) {
        return toJson(relayResult);
      }
      return toJson({
        ok: true,
        command: 'relay',
        session: parsed.options.session,
        ...relayResult,
      });
    }

    throw new Error(`unsupported command: ${parsed.command}`);
  } catch (error) {
    throw classifyError(error);
  }
}

module.exports = {
  createBridge,
  formatHelp,
  normalizePane,
  parseArgv,
  runCli,
  withSessionArgs,
  looksLikePaneId,
};
