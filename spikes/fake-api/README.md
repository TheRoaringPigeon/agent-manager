# Experiment: the real Claude CLI with a fake API

Phase 1 of `docs/REAL_CLI_TESTS.md`. It worked: background sessions run with an invented key and scripted replies. What it showed is in `docs/FINDINGS.md`. Throwaway code, so learn from it, but do not build on it.

- `server.mjs`: the fake API, on 127.0.0.1 only. Words in the prompt choose the reply:

| Prompt | Reply |
|---|---|
| `SCRIPT_RUN <command>` | Runs the command, then finishes |
| `SCRIPT_ASK` | Asks the user a question |
| `SCRIPT_END <state>` | Ends the turn in that state: `done`, `blocked`, `failed` or `working` |
| `SCRIPT_FAIL` | An API error |
| Anything else | One line of text |

- `claude.mjs`: runs `claude.exe` with its own config folder, and refuses to run without one. It needs `SPIKE_ROOT`, a temporary folder that holds `config/`, `work/` and a `spike-marker` file with an invented key, and `SPIKE_PORT`.
- `tty.mjs`: answers prompts in a terminal.

Always finish with `node claude.mjs daemon stop --any`, never with plain `claude`.
