const RELAY_TARGETS = Object.freeze({
  codex: 'codex',
  claude: 'claude',
});

const MARKERS = Object.freeze({
  codex: 'TO_CLAUDE:',
  claude: 'TO_CODEX:',
});

const SPEAKER_TO_TARGET = Object.freeze({
  codex: RELAY_TARGETS.claude,
  claude: RELAY_TARGETS.codex,
});

function parseRelayOutput({ speaker, output }) {
  const normalized = String(output ?? '');
  const lines = normalized.split(/\r?\n/);
  const marker = MARKERS[speaker];

  if (!marker) {
    throw new Error(`unknown relay speaker: ${speaker}`);
  }

  // Pane output is cumulative, not an event stream: compare the newest relay
  // marker and the newest END_CONVO line by position so older end markers do
  // not suppress a later valid handoff.
  let latestEndIndex = -1;
  let latestRelayIndex = -1;
  let message = null;

  for (const [index, rawLine] of lines.entries()) {
    const line = rawLine.trim();

    if (line === 'END_CONVO') {
      latestEndIndex = index;
      continue;
    }

    if (!line.startsWith(marker)) {
      continue;
    }

    const body = line.slice(marker.length).trim();
    if (!body) {
      continue;
    }

    latestRelayIndex = index;
    message = {
      speaker,
      target: SPEAKER_TO_TARGET[speaker],
      body,
      dedupeKey: `${speaker}:${line}`,
    };
  }

  return {
    stop: latestEndIndex > latestRelayIndex,
    message,
  };
}

module.exports = {
  RELAY_TARGETS,
  parseRelayOutput,
};
