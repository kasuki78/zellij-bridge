# zellij-bridge

Agent-friendly CLI for controlling Zellij panes with stable pane-target resolution, guarded input, and output synchronization.

## Current Features

- `list` to inspect panes in the current or named session
- `resolve` to map a pane target to a concrete pane id
- `read` to dump scrollback and mark a pane as "read"
- `send` to write text to a pane after a required read
- `send-line` to write text and press Enter
- `enter` to send Enter to a pane
- `run` to open a named Zellij pane and start a command
- `relay` to forward `TO_CLAUDE:` and `TO_CODEX:` messages between two panes
- `wait-output` to block until pane output matches `--contains` or `--regex`

## Pane Targets

A `<pane-target>` can be:

- a concrete pane id such as `terminal_7` or `plugin_2`
- a bare integer like `7` which resolves to `terminal_7`
- a pane name such as `logs` or `server`

If a pane name matches multiple panes, the command fails with an ambiguity error instead of guessing.

## Relay Protocol

The relay command watches for explicit protocol markers in cumulative pane output:

- `TO_CLAUDE: <message>` forwards the message from Codex to Claude
- `TO_CODEX: <message>` forwards the message from Claude to Codex
- `END_CONVO` stops the relay loop once it appears after the latest relay message

Typical relay flow:

```bash
zellij-bridge relay \
  --codex-pane terminal_1 \
  --claude-pane terminal_2 \
  --max-rounds 6 \
  --poll-interval-ms 500
```

## Guard Model

`send`, `send-line`, and `enter` require the target pane to be read first.

Typical flow:

```bash
zellij-bridge read server
zellij-bridge send-line server -- "pnpm dev"
zellij-bridge wait-output server --contains "ready" --attempts 40 --interval-ms 250
```

## Commands

```bash
zellij-bridge list
zellij-bridge resolve <pane-target>
zellij-bridge wait-output <pane-target> --contains <text>
zellij-bridge wait-output <pane-target> --regex <pattern>
zellij-bridge read <pane-target>
zellij-bridge send <pane-target> -- <text>
zellij-bridge send-line <pane-target> -- <text>
zellij-bridge enter <pane-target>
zellij-bridge run [--name <name>] -- <command...>
zellij-bridge relay --codex-pane <pane-target> --claude-pane <pane-target> [--max-rounds <n>] [--poll-interval-ms <n>]
```

Global options:

- `--session <name>` to target a specific Zellij session
- `--json` to emit stable JSON responses for automation
- `relay` defaults to `--max-rounds 6` and `--poll-interval-ms 500`

`wait-output` options:

- `--contains <text>` exact substring match
- `--regex <pattern>` regular expression match
- `--attempts <n>` maximum poll attempts
- `--interval-ms <n>` delay between poll attempts in milliseconds

## Development

Run tests:

```bash
npm test
```

Link locally as a global command:

```bash
npm link
```

Then use:

```bash
zellij-bridge help
```
