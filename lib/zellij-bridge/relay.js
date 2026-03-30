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

      const lastForwardedOutputBySpeaker = new Map();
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
        const hasMessage = Boolean(message);
        const isDuplicate =
          hasMessage && lastForwardedOutputBySpeaker.get(activeSpeaker) === activeOutput;

        if (hasMessage && !isDuplicate) {
          const targetSpeaker = message.target;

          lastForwardedOutputBySpeaker.set(activeSpeaker, activeOutput);
          await sendToPane(
            targetSpeaker,
            `[From ${activeSpeaker === 'codex' ? 'Codex' : 'Claude'}]\n${message.body}`,
            paneBySpeaker[targetSpeaker]
          );

          rounds += 1;
          activeSpeaker = targetSpeaker;

          if (activeParsed.stop || inactiveParsed.stop) {
            return {
              stopReason: 'end-convo',
              rounds,
              activeSpeaker,
            };
          }

          continue;
        }

        if (activeParsed.stop || inactiveParsed.stop) {
          return {
            stopReason: 'end-convo',
            rounds,
            activeSpeaker,
          };
        }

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
