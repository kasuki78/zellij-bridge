const { parseRelayOutput } = require('./protocol');

const RELAY_MARKERS = Object.freeze({
  codex: 'TO_CLAUDE:',
  claude: 'TO_CODEX:',
});

function countExactLineOccurrences(output, exactLine) {
  let occurrence = 0;

  for (const rawLine of String(output ?? '').split(/\r?\n/)) {
    if (rawLine.trim() === exactLine) {
      occurrence += 1;
    }
  }

  return occurrence;
}

function findLatestRelayMarkerLine(speaker, output) {
  const marker = RELAY_MARKERS[speaker];

  if (!marker) {
    return null;
  }

  let latestMarkerLine = null;

  for (const rawLine of String(output ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith(marker) && line.slice(marker.length).trim()) {
      latestMarkerLine = line;
    }
  }

  return latestMarkerLine;
}

function getMessageOccurrenceSignature(message, markerLine, output) {
  if (!message) {
    return null;
  }

  if (!markerLine) {
    return null;
  }

  const occurrence = countExactLineOccurrences(output, markerLine);

  return `${message.dedupeKey}#${occurrence}`;
}

function analyzeSpeakerOutput({ speaker, output, stopWatermark }) {
  const parsed = parseRelayOutput({ speaker, output });
  const message = parsed.message;
  const markerLine = findLatestRelayMarkerLine(speaker, output);
  const messageOccurrence = markerLine ? countExactLineOccurrences(output, markerLine) : 0;
  const endConvoOccurrence = countExactLineOccurrences(output, 'END_CONVO');
  const hasFreshStop = parsed.stop && endConvoOccurrence > stopWatermark;
  const nextStopWatermark =
    !parsed.stop && endConvoOccurrence > stopWatermark
      ? endConvoOccurrence
      : stopWatermark;
  const messageSignature = getMessageOccurrenceSignature(message, markerLine, output);

  return {
    hasFreshStop,
    message,
    messageOccurrence,
    messageSignature,
    nextStopWatermark,
  };
}

function createRelay(options = {}) {
  const readPane = options.readPane;
  const sendToPane = options.sendToPane;
  const sleep =
    options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  if (typeof readPane !== 'function') {
    throw new Error('createRelay requires readPane');
  }
  if (typeof sendToPane !== 'function') {
    throw new Error('createRelay requires sendToPane');
  }

  return {
    async run({ codexPane, claudePane, maxRounds, pollIntervalMs }) {
      const paneBySpeaker = {
        codex: codexPane,
        claude: claudePane,
      };

      const seenMessageSignatures = new Set();
      const seenMessages = [];
      const stopWatermarkBySpeaker = new Map([
        ['codex', 0],
        ['claude', 0],
      ]);
      let activeSpeaker = 'codex';
      let rounds = 0;

      while (rounds < maxRounds) {
        const inactiveSpeaker = activeSpeaker === 'codex' ? 'claude' : 'codex';
        const activeOutput = await readPane(activeSpeaker, paneBySpeaker[activeSpeaker]);
        const inactiveOutput = await readPane(
          inactiveSpeaker,
          paneBySpeaker[inactiveSpeaker]
        );

        const activeAnalysis = analyzeSpeakerOutput({
          speaker: activeSpeaker,
          output: activeOutput,
          stopWatermark: stopWatermarkBySpeaker.get(activeSpeaker) ?? 0,
        });
        const inactiveAnalysis = analyzeSpeakerOutput({
          speaker: inactiveSpeaker,
          output: inactiveOutput,
          stopWatermark: stopWatermarkBySpeaker.get(inactiveSpeaker) ?? 0,
        });

        stopWatermarkBySpeaker.set(activeSpeaker, activeAnalysis.nextStopWatermark);
        stopWatermarkBySpeaker.set(
          inactiveSpeaker,
          inactiveAnalysis.nextStopWatermark
        );

        if (inactiveAnalysis.hasFreshStop) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
            seenMessages,
          };
        }

        const message = activeAnalysis.message;
        const messageSignature = activeAnalysis.messageSignature;
        const hasSeenMessage = messageSignature
          ? seenMessageSignatures.has(messageSignature)
          : false;

        if (message && !hasSeenMessage) {
          const targetSpeaker = message.target;

          seenMessageSignatures.add(messageSignature);
          seenMessages.push({
            speaker: activeSpeaker,
            target: targetSpeaker,
            body: message.body,
            dedupeKey: message.dedupeKey,
            occurrence: activeAnalysis.messageOccurrence,
          });

          await sendToPane(
            targetSpeaker,
            `[From ${activeSpeaker === 'codex' ? 'Codex' : 'Claude'}]\n${message.body}`,
            paneBySpeaker[targetSpeaker]
          );

          rounds += 1;
          activeSpeaker = targetSpeaker;

          if (activeAnalysis.hasFreshStop) {
            return {
              stopReason: 'end-convo',
              rounds,
              activeSpeaker,
              seenMessages,
            };
          }

          continue;
        }

        if (activeAnalysis.hasFreshStop) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
            seenMessages,
          };
        }

        await sleep(pollIntervalMs);
      }

      return {
        stopReason: 'max-rounds',
        rounds,
        activeSpeaker,
        seenMessages,
      };
    },
  };
}

module.exports = {
  createRelay,
  getMessageOccurrenceSignature,
};
