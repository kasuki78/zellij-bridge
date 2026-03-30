const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_TTL_MS = 5 * 60 * 1000;

function defaultGuardPath(paneId) {
  const safePaneId = String(paneId).replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(os.tmpdir(), `zellij-bridge-read-${safePaneId}.json`);
}

function createGuardStore(options = {}) {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const guardPathForPane = options.guardPathForPane ?? defaultGuardPath;
  const readFile = options.readFile ?? fs.readFileSync;
  const writeFile = options.writeFile ?? fs.writeFileSync;

  return {
    markRead(paneId) {
      const payload = JSON.stringify({ paneId, readAt: Date.now() });
      writeFile(guardPathForPane(paneId), payload, 'utf8');
    },

    requireRead(paneId) {
      let parsed;
      try {
        parsed = JSON.parse(readFile(guardPathForPane(paneId), 'utf8'));
      } catch (error) {
        throw new Error(`must read pane before send: ${paneId}`);
      }

      if (!parsed.readAt || Date.now() - parsed.readAt > ttlMs) {
        throw new Error(`read expired for pane: ${paneId}`);
      }
    },
  };
}

module.exports = {
  DEFAULT_TTL_MS,
  createGuardStore,
  defaultGuardPath,
};
