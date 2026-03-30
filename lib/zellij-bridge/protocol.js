const RELAY_TARGETS = {
  codex: 'codex',
  claude: 'claude',
};

const MARKERS = {
  codex: 'TO_CLAUDE:',
  claude: 'TO_CODEX:',
};

function parseRelayOutput({ speaker, output }) {
  const normalized = String(output ?? '');
  const lines = normalized.split(/\r?\n/);
  const marker = MARKERS[speaker];

  if (!marker) {
    throw new Error(`unknown relay speaker: ${speaker}`);
  }

  let stop = false;
  let message = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line === 'END_CONVO') {
      stop = true;
      continue;
    }

    if (!line.startsWith(marker)) {
      continue;
    }

    const body = line.slice(marker.length).trim();
    if (!body) {
      continue;
    }

    message = {
      speaker,
      target: speaker === 'codex' ? RELAY_TARGETS.claude : RELAY_TARGETS.codex,
      body,
      dedupeKey: `${speaker}:${line}`,
    };
  }

  return {
    stop,
    message,
  };
}

module.exports = {
  RELAY_TARGETS,
  parseRelayOutput,
};
