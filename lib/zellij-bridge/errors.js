class BridgeError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.exitCode = options.exitCode ?? 1;
    this.details = options.details ?? null;
  }
}

function classifyError(error) {
  if (error instanceof BridgeError) {
    return error;
  }

  const message = error?.message ?? String(error);

  if (
    message.startsWith('unknown command:') ||
    message.includes('requires <') ||
    message.includes('requires --') ||
    message.includes('requires a value after') ||
    message.includes('must be a positive integer') ||
    message.includes('must be a non-negative integer') ||
    message.startsWith('invalid regex pattern:') ||
    message.startsWith('missing value after --session') ||
    message.startsWith('unknown wait-output option:') ||
    message.startsWith('unknown run option:') ||
    message.includes('accepts only one of --contains or --regex') ||
    message.includes('requires either --contains <text> or --regex <pattern>')
  ) {
    return new BridgeError('INVALID_ARGUMENT', message);
  }

  if (message.startsWith('pane target not found:')) {
    return new BridgeError('PANE_NOT_FOUND', message);
  }

  if (message.startsWith('pane target is ambiguous:')) {
    return new BridgeError('PANE_AMBIGUOUS', message);
  }

  if (message.startsWith('must read pane before send:')) {
    return new BridgeError('GUARD_REQUIRED', message);
  }

  if (message.startsWith('read expired for pane:')) {
    return new BridgeError('GUARD_EXPIRED', message);
  }

  if (message.startsWith('wait-output timed out for ')) {
    return new BridgeError('WAIT_TIMEOUT', message);
  }

  if (message === 'There is no active session!') {
    return new BridgeError('NO_ACTIVE_SESSION', message);
  }

  return new BridgeError('INTERNAL_ERROR', message);
}

function serializeError(error, json) {
  const classified = classifyError(error);

  if (json) {
    return JSON.stringify(
      {
        ok: false,
        error: {
          code: classified.code,
          message: classified.message,
        },
      },
      null,
      2
    );
  }

  return `error [${classified.code}]: ${classified.message}\n`;
}

module.exports = {
  BridgeError,
  classifyError,
  serializeError,
};
