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

  if (lines.some((line) => line.trim() === 'END_CONVO')) {
    return { stop: true, message: null };
  }

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (!line.startsWith(marker)) {
      continue;
    }

    const body = line.slice(marker.length).trim();
    if (!body) {
      continue;
    }

    return {
      stop: false,
      message: {
        speaker,
        target: speaker === 'codex' ? RELAY_TARGETS.claude : RELAY_TARGETS.codex,
        body,
        dedupeKey: `${speaker}:${line}`,
      },
    };
  }

  return { stop: false, message: null };
}

module.exports = {
  MARKERS,
  RELAY_TARGETS,
  parseRelayOutput,
};
