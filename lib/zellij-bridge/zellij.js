const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

async function runZellij(args, options = {}) {
  try {
    const { stdout } = await execFileAsync('zellij', args, {
      cwd: options.cwd ?? process.cwd(),
      env: options.env ?? process.env,
      maxBuffer: options.maxBuffer ?? 10 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const stderr = error.stderr ? String(error.stderr).trim() : '';
    const stdout = error.stdout ? String(error.stdout).trim() : '';
    const detail = stderr || stdout || error.message;
    throw new Error(detail);
  }
}

module.exports = {
  runZellij,
};
