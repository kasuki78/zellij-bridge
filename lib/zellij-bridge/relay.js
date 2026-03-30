const { parseRelayOutput } = require('./protocol');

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

      const seen = new Set();
      let activeSpeaker = 'codex';
      let rounds = 0;

      while (rounds < maxRounds) {
        const output = await readPane(activeSpeaker, paneBySpeaker[activeSpeaker]);
        const parsed = parseRelayOutput({ speaker: activeSpeaker, output });

        if (parsed.message) {
          const { message } = parsed;
          const targetSpeaker = message.target;
          const isDuplicate = seen.has(message.dedupeKey);

          if (!isDuplicate) {
            seen.add(message.dedupeKey);
            await sendToPane(
              targetSpeaker,
              `[From ${activeSpeaker === 'codex' ? 'Codex' : 'Claude'}]\n${message.body}`,
              paneBySpeaker[targetSpeaker]
            );
          }

          rounds += 1;
          activeSpeaker = targetSpeaker;

          if (parsed.stop) {
            return {
              stopReason: 'end-convo',
              rounds,
              activeSpeaker,
            };
          }

          continue;
        }

        if (parsed.stop) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
          };
        }

        activeSpeaker = activeSpeaker === 'codex' ? 'claude' : 'codex';
        await sleep(pollIntervalMs);
      }

      return {
        stopReason: 'max-rounds',
        rounds,
        activeSpeaker,
      };
    },
  };
}

module.exports = {
  createRelay,
};
