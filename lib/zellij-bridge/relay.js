const { parseRelayOutput } = require('./protocol');

function getMessageOccurrenceSignature(message, output) {
  if (!message) {
    return null;
  }

  const lines = String(output ?? '').split(/\r?\n/);
  const markerLine = message.dedupeKey.slice(message.speaker.length + 1);
  let latestLineIndex = -1;

  for (const [index, rawLine] of lines.entries()) {
    if (rawLine.trim() === markerLine) {
      latestLineIndex = index;
    }
  }

  return `${message.dedupeKey}@${latestLineIndex}`;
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
      const initialOutputBySpeaker = new Map();
      let activeSpeaker = 'codex';
      let rounds = 0;

      while (rounds < maxRounds) {
        const inactiveSpeaker = activeSpeaker === 'codex' ? 'claude' : 'codex';
        const activeOutput = await readPane(activeSpeaker, paneBySpeaker[activeSpeaker]);
        const inactiveOutput = await readPane(
          inactiveSpeaker,
          paneBySpeaker[inactiveSpeaker]
        );
        const activeParsed = parseRelayOutput({ speaker: activeSpeaker, output: activeOutput });
        const inactiveParsed = parseRelayOutput({
          speaker: inactiveSpeaker,
          output: inactiveOutput,
        });
        const message = activeParsed.message;
        const messageSignature = getMessageOccurrenceSignature(message, activeOutput);
        const hasSeenMessage = messageSignature ? seenMessageSignatures.has(messageSignature) : false;
        const inactiveOutputChangedSinceStart =
          initialOutputBySpeaker.has(inactiveSpeaker) &&
          initialOutputBySpeaker.get(inactiveSpeaker) !== inactiveOutput;

        if (!initialOutputBySpeaker.has(activeSpeaker)) {
          initialOutputBySpeaker.set(activeSpeaker, activeOutput);
        }
        if (!initialOutputBySpeaker.has(inactiveSpeaker)) {
          initialOutputBySpeaker.set(inactiveSpeaker, inactiveOutput);
        }

        if (message && !hasSeenMessage) {
          const targetSpeaker = message.target;

          seenMessageSignatures.add(messageSignature);
          await sendToPane(
            targetSpeaker,
            `[From ${activeSpeaker === 'codex' ? 'Codex' : 'Claude'}]\n${message.body}`,
            paneBySpeaker[targetSpeaker]
          );

          rounds += 1;
          activeSpeaker = targetSpeaker;

          if (activeParsed.stop || (inactiveParsed.stop && inactiveOutputChangedSinceStart)) {
            return {
              stopReason: 'end-convo',
              rounds,
              activeSpeaker,
              seenMessages: [...seenMessageSignatures],
            };
          }

          continue;
        }

        if (activeParsed.stop || (inactiveParsed.stop && inactiveOutputChangedSinceStart)) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
            seenMessages: [...seenMessageSignatures],
          };
        }

        await sleep(pollIntervalMs);
      }

      return {
        stopReason: 'max-rounds',
        rounds,
        activeSpeaker,
        seenMessages: [...seenMessageSignatures],
      };
    },
  };
}

module.exports = {
  createRelay,
  getMessageOccurrenceSignature,
};
